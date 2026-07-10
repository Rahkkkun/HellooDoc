import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const logStep = (step: string, details?: any) => {
  const detailsStr = details ? ` - ${JSON.stringify(details)}` : '';
  console.log(`[CHECK-SUBSCRIPTION] ${step}${detailsStr}`);
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    logStep("Function started");

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) throw new Error("STRIPE_SECRET_KEY is not set");
    logStep("Stripe key verified");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header provided");
    logStep("Authorization header found");

    const token = authHeader.replace("Bearer ", "");
    logStep("Authenticating user with token");
    
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Authentication error: ${userError.message}`);
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated or email not available");
    logStep("User authenticated", { userId: user.id, email: user.email });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    
    if (customers.data.length === 0) {
      logStep("No customer found, returning unsubscribed state");
      return new Response(JSON.stringify({ 
        subscribed: false,
        product_id: null,
        subscription_end: null 
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const customerId = customers.data[0].id;
    logStep("Found Stripe customer", { customerId });

    const subscriptions = await stripe.subscriptions.list({
      customer: customerId,
      status: "active",
      limit: 1,
    });
    const hasActiveSub = subscriptions.data.length > 0;
    let productId: string | null = null;
    let subscriptionEnd: string | null = null;

    if (hasActiveSub) {
      const subscription = subscriptions.data[0];

      // Stripe should always provide these, but we guard to avoid runtime crashes
      const currentPeriodEnd = (subscription as any).current_period_end;
      const currentPeriodStart = (subscription as any).current_period_start;

      if (typeof currentPeriodEnd === 'number' && Number.isFinite(currentPeriodEnd)) {
        subscriptionEnd = new Date(currentPeriodEnd * 1000).toISOString();
      } else {
        logStep("Active subscription missing current_period_end", { currentPeriodEnd });
        subscriptionEnd = null;
      }

      logStep("Active subscription found", { subscriptionId: subscription.id, endDate: subscriptionEnd });

      const item = subscription.items?.data?.[0];
      const priceProduct = item?.price?.product;
      productId = typeof priceProduct === 'string' ? priceProduct : null;
      logStep("Determined subscription tier", { productId });

      // --- Credit top-up (idempotent per billing period) ---
      // NOTE: We intentionally handle credits server-side so it can't be spoofed from the client.
      const PRODUCT_TO_CREDITS: Record<string, number> = {
        // Basic: 5 consultations => 10 credits (2 credits per consult)
        "prod_TmAC9A9wQKBp95": 10,
        // Standard: 15 consultations => 30 credits
        "prod_TmAEu7R2dnzuLJ": 30,
        // Premium: effectively unlimited (large balance)
        "prod_TmAEMdTIykeEpk": 1000000,
      };

      const creditGrant = productId ? PRODUCT_TO_CREDITS[productId] : undefined;
      const grantKey = `subscription_credit:${subscription.id}:${currentPeriodStart ?? 'unknown'}`;

      if (typeof creditGrant === 'number' && creditGrant > 0) {
        const { data: existingTx, error: txCheckError } = await supabaseClient
          .from('credit_transactions')
          .select('id')
          .eq('user_id', user.id)
          .eq('type', 'subscription')
          .eq('description', grantKey)
          .limit(1);

        if (txCheckError) {
          logStep('Credit transaction lookup failed', { message: txCheckError.message });
        }

        const alreadyGranted = (existingTx?.length ?? 0) > 0;

        if (!alreadyGranted) {
          const { data: creditsRow, error: creditsReadError } = await supabaseClient
            .from('patient_credits')
            .select('id, balance')
            .eq('user_id', user.id)
            .maybeSingle();

          if (creditsReadError) {
            logStep('Failed to read patient credits', { message: creditsReadError.message });
          } else {
            const currentBalance = creditsRow?.balance ?? 0;
            const newBalance = currentBalance + creditGrant;

            if (creditsRow?.id) {
              const { error: creditsUpdateError } = await supabaseClient
                .from('patient_credits')
                .update({ balance: newBalance })
                .eq('id', creditsRow.id);

              if (creditsUpdateError) {
                logStep('Failed to update patient credits', { message: creditsUpdateError.message });
              }
            } else {
              const { error: creditsInsertError } = await supabaseClient
                .from('patient_credits')
                .insert({ user_id: user.id, balance: newBalance });

              if (creditsInsertError) {
                logStep('Failed to insert patient credits', { message: creditsInsertError.message });
              }
            }

            const { error: txInsertError } = await supabaseClient
              .from('credit_transactions')
              .insert({
                user_id: user.id,
                amount: creditGrant,
                type: 'subscription',
                description: grantKey,
              });

            if (txInsertError) {
              logStep('Failed to insert credit transaction', { message: txInsertError.message });
            } else {
              logStep('Subscription credits granted', { creditGrant, grantKey });
            }
          }
        } else {
          logStep('Subscription credits already granted for this period', { grantKey });
        }
      } else {
        logStep('No credit mapping for product, skipping credit grant', { productId });
      }
    } else {
      logStep("No active subscription found");
    }

    return new Response(JSON.stringify({
      subscribed: hasActiveSub,
      product_id: productId,
      subscription_end: subscriptionEnd
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logStep("ERROR in check-subscription", { message: errorMessage });
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
