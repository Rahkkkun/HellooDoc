import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CreditCard, History, Crown, ArrowLeft, Check, Sparkles, Settings, Loader2, Wallet } from 'lucide-react';
import { Header } from '@/components/Header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { SUBSCRIPTION_PLANS, getPlanByProductId, type SubscriptionPlan } from '@/lib/subscriptionPlans';

interface Transaction {
  id: string;
  amount: number;
  type: string;
  description: string | null;
  created_at: string;
}

interface SubscriptionStatus {
  subscribed: boolean;
  product_id: string | null;
  subscription_end: string | null;
}

const Credits = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, userRole, loading: authLoading, session } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [creditBalance, setCreditBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [checkingSubscription, setCheckingSubscription] = useState(false);
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && (!user || userRole !== 'patient')) {
      navigate('/');
    }
  }, [user, userRole, authLoading, navigate]);

  useEffect(() => {
    if (user && userRole === 'patient' && session) {
      fetchData();
    }
  }, [user, userRole, session]);

  // Handle success/cancel URL params
  useEffect(() => {
    const success = searchParams.get('success');
    const canceled = searchParams.get('canceled');

    if (success === 'true') {
      toast.success('Payment successful! Syncing your new plan...');
      // Poll check-subscription until the product_id updates (webhook race)
      const previousProductId = subscriptionStatus?.product_id ?? null;
      let cancelled = false;
      let attempts = 0;
      const MAX_ATTEMPTS = 12; // ~24s
      const poll = async () => {
        while (!cancelled && attempts < MAX_ATTEMPTS) {
          attempts++;
          try {
            const { data } = await supabase.functions.invoke('check-subscription', {
              headers: { Authorization: `Bearer ${session?.access_token}` },
            });
            if (data?.subscribed && data.product_id && data.product_id !== previousProductId) {
              setSubscriptionStatus(data);
              await fetchTransactions();
              toast.success('Your new plan is now active!');
              return;
            }
            // Still set latest data so UI is fresh
            if (data) setSubscriptionStatus(data);
          } catch (e) {
            console.error('Polling check-subscription failed', e);
          }
          await new Promise((r) => setTimeout(r, 2000));
        }
      };
      poll();
      navigate('/credits', { replace: true });
      return () => {
        cancelled = true;
      };
    } else if (canceled === 'true') {
      toast.info('Subscription canceled.');
      navigate('/credits', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, navigate, session?.access_token]);

  const fetchData = async () => {
    try {
      await Promise.all([
        checkSubscription(),
        fetchTransactions(),
        fetchCreditBalance(),
      ]);
    } finally {
      setLoading(false);
    }
  };

  const fetchCreditBalance = async () => {
    try {
      const { data } = await supabase
        .from('patient_credits')
        .select('balance')
        .eq('user_id', user?.id)
        .maybeSingle();
      
      setCreditBalance(data?.balance || 0);
    } catch (error) {
      console.error('Error fetching credit balance:', error);
    }
  };

  const checkSubscription = async () => {
    if (!session?.access_token) return;
    
    setCheckingSubscription(true);
    try {
      const { data, error } = await supabase.functions.invoke('check-subscription', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) {
        console.error('Error checking subscription:', error);
        return;
      }

      setSubscriptionStatus(data);
    } catch (error) {
      console.error('Error checking subscription:', error);
    } finally {
      setCheckingSubscription(false);
    }
  };

  const fetchTransactions = async () => {
    try {
      const { data: transactionData } = await supabase
        .from('credit_transactions')
        .select('*')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false })
        .limit(10);

      setTransactions(transactionData || []);
    } catch (error) {
      console.error('Error fetching transactions:', error);
    }
  };

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    if (!session?.access_token) {
      toast.error('Please sign in to subscribe');
      return;
    }

    setSubscribingPlanId(plan.id);
    try {
      const { data, error } = await supabase.functions.invoke('create-checkout', {
        body: { priceId: plan.priceId },
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) {
        throw new Error(error.message);
      }

      if (data?.url) {
        // Open in a new tab — Stripe Checkout cannot be loaded inside a preview iframe
        window.open(data.url, '_blank', 'noopener,noreferrer');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to start checkout');
    } finally {
      setSubscribingPlanId(null);
    }
  };

  const handleManageSubscription = async () => {
    if (!session?.access_token) {
      toast.error('Please sign in');
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke('customer-portal', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) {
        throw new Error(error.message);
      }

       if (data?.url) {
         window.open(data.url, '_blank', 'noopener,noreferrer');
       }
    } catch (error: any) {
      toast.error(error.message || 'Failed to open subscription management');
    }
  };

  const getTransactionIcon = (type: string) => {
    switch (type) {
      case 'purchase':
      case 'subscription':
        return <CreditCard className="h-4 w-4 text-green-500" />;
      case 'consultation':
        return <CreditCard className="h-4 w-4 text-red-500" />;
      case 'refund':
        return <CreditCard className="h-4 w-4 text-blue-500" />;
      case 'welcome_bonus':
        return <Sparkles className="h-4 w-4 text-primary" />;
      default:
        return <CreditCard className="h-4 w-4" />;
    }
  };

  const currentPlan = subscriptionStatus?.product_id 
    ? getPlanByProductId(subscriptionStatus.product_id)
    : null;

  // Compute video sessions remaining based on the active plan
  const consultationsUsedThisMonth = (() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return transactions
      .filter((t) => t.type === 'consultation' && new Date(t.created_at) >= monthStart)
      .length;
  })();

  const sessionsDisplay = (() => {
    if (!subscriptionStatus?.subscribed || !currentPlan) {
      return { value: '0', suffix: 'sessions', sub: 'Subscribe to a plan' };
    }
    if (currentPlan.consultations === -1) {
      return { value: '∞', suffix: 'unlimited', sub: `${consultationsUsedThisMonth} used this month` };
    }
    const remaining = Math.max(0, currentPlan.consultations - consultationsUsedThisMonth);
    return {
      value: String(remaining),
      suffix: 'sessions',
      sub: `${consultationsUsedThisMonth} of ${currentPlan.consultations} used this month`,
    };
  })();

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="container mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold gradient-text">My Subscription</h1>
            <p className="text-muted-foreground">Manage your subscription and view billing history</p>
          </div>
        </div>

        {/* Test Mode Banner */}
        <Card className="glass mb-6 border-yellow-500/50 bg-yellow-500/10">
          <CardContent className="flex items-center gap-3 p-4">
            <Sparkles className="h-5 w-5 text-yellow-500" />
            <p className="text-sm">
              <strong>Test Mode:</strong> All payments are simulated. Use test card <code className="bg-muted px-1 rounded">4242 4242 4242 4242</code> with any future date and CVC.
            </p>
          </CardContent>
        </Card>

        {/* Sessions Remaining Card */}
        <Card className="glass mb-6">
          <CardContent className="flex items-center justify-between p-6">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-xl bg-gradient-to-r from-green-500 to-emerald-500 flex items-center justify-center">
                <Wallet className="h-7 w-7 text-white" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Video Sessions Remaining</p>
                <p className="text-3xl font-bold">
                  {sessionsDisplay.value} <span className="text-lg text-muted-foreground">{sessionsDisplay.suffix}</span>
                </p>
                <p className="text-xs text-muted-foreground mt-1">{sessionsDisplay.sub}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Current Subscription Status */}
        <Card className="glass mb-8">
          <CardContent className="flex items-center justify-between p-8">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 rounded-xl bg-gradient-to-r from-primary to-accent flex items-center justify-center">
                <Crown className="h-8 w-8 text-primary-foreground" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Current Plan</p>
                <p className="text-2xl font-bold">
                  {subscriptionStatus?.subscribed && currentPlan 
                    ? currentPlan.name 
                    : 'No Active Subscription'}
                </p>
                {subscriptionStatus?.subscription_end && (
                  <p className="text-sm text-muted-foreground">
                    Renews on {format(new Date(subscriptionStatus.subscription_end), 'MMM d, yyyy')}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button 
                variant="outline" 
                size="sm" 
                onClick={checkSubscription}
                disabled={checkingSubscription}
              >
                {checkingSubscription ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Refresh Status'
                )}
              </Button>
              {subscriptionStatus?.subscribed && (
                <Button variant="outline" onClick={handleManageSubscription}>
                  <Settings className="h-4 w-4 mr-2" />
                  Manage Subscription
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Subscription Plans */}
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
          <Crown className="h-5 w-5 text-primary" />
          Subscription Plans
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isCurrentPlan = currentPlan?.id === plan.id;
            return (
              <Card 
                key={plan.id} 
                className={`glass hover:scale-[1.02] transition-all duration-300 flex flex-col ${
                  isCurrentPlan ? 'ring-2 ring-primary' : ''
                }`}
              >
                <CardHeader className="pb-4">
                  <div className="flex items-center justify-between mb-2">
                    <CardTitle className="text-xl font-bold">{plan.name}</CardTitle>
                    {isCurrentPlan && (
                      <Badge className="bg-primary text-primary-foreground">
                        Your Plan
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="text-sm">
                    {plan.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col">
                  <div className="mb-4">
                    <span className="text-4xl font-bold">₹{plan.price}</span>
                    <span className="text-muted-foreground">/month</span>
                  </div>
                  <p className="text-sm text-muted-foreground mb-4">{plan.billing}</p>
                  
                  <div className="space-y-2 mb-6 flex-1">
                    {plan.features.map((feature, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-primary" />
                        <span className="text-sm">{feature}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-auto">
                    {isCurrentPlan ? (
                      <Button variant="outline" className="w-full" disabled>
                        Current Plan
                      </Button>
                    ) : (
                      <Button 
                        className="w-full"
                        onClick={() => handleSubscribe(plan)}
                        disabled={subscribingPlanId === plan.id}
                      >
                        {subscribingPlanId === plan.id ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Loading...
                          </>
                        ) : (
                          'Subscribe'
                        )}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Transaction History */}
        <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
          <History className="h-5 w-5" />
          Recent Transactions
        </h2>
        <Card className="glass">
          <CardContent className="p-0">
            {transactions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <History className="h-12 w-12 mb-4 opacity-50" />
                <p>No transactions yet</p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {transactions.map((transaction) => (
                  <div key={transaction.id} className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                      {getTransactionIcon(transaction.type)}
                      <div>
                        <p className="font-medium capitalize">{transaction.type}</p>
                        <p className="text-sm text-muted-foreground">{transaction.description}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`font-semibold ${
                        transaction.type === 'purchase' || transaction.type === 'refund' || transaction.type === 'subscription' || transaction.type === 'welcome_bonus' 
                          ? 'text-green-500' 
                          : 'text-red-500'
                      }`}>
                        {transaction.type === 'purchase' || transaction.type === 'refund' || transaction.type === 'subscription' || transaction.type === 'welcome_bonus' 
                          ? '+' 
                          : '-'}{Math.abs(transaction.amount)} credits
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {format(new Date(transaction.created_at), 'MMM d, yyyy')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default Credits;
