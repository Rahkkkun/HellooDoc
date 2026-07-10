import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Twilio SMS function
async function sendSMS(to: string, message: string): Promise<any> {
  const accountSid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const authToken = Deno.env.get("TWILIO_AUTH_TOKEN");
  const fromNumber = Deno.env.get("TWILIO_PHONE_NUMBER");

  if (!accountSid || !authToken || !fromNumber) {
    console.log("Twilio credentials not configured, skipping SMS");
    return null;
  }

  // Clean and validate phone number
  const cleanPhone = to.replace(/\D/g, '');
  if (cleanPhone.length < 10) {
    console.log(`Invalid phone number: ${to}`);
    return null;
  }

  const formattedPhone = cleanPhone.startsWith('1') ? `+${cleanPhone}` : `+1${cleanPhone}`;

  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const auth = btoa(`${accountSid}:${authToken}`);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      To: formattedPhone,
      From: fromNumber,
      Body: message,
    }),
  });

  const result = await response.json();
  if (!response.ok) {
    console.error("Twilio SMS error:", result);
    return null;
  }

  console.log("SMS sent successfully:", result.sid);
  return result;
}

const handler = async (req: Request): Promise<Response> => {
  console.log("check-appointment-reminders function called at:", new Date().toISOString());

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Find appointments that are confirmed and starting within the next 15 minutes
    const now = new Date();
    const fifteenMinutesFromNow = new Date(now.getTime() + 15 * 60 * 1000);
    const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);

    console.log(`Checking for appointments between ${fiveMinutesFromNow.toISOString()} and ${fifteenMinutesFromNow.toISOString()}`);

    const { data: appointments, error: appointmentsError } = await supabaseClient
      .from("appointments")
      .select("*")
      .eq("status", "confirmed")
      .gte("scheduled_at", fiveMinutesFromNow.toISOString())
      .lte("scheduled_at", fifteenMinutesFromNow.toISOString());

    if (appointmentsError) {
      console.error("Error fetching appointments:", appointmentsError);
      throw appointmentsError;
    }

    console.log(`Found ${appointments?.length || 0} appointments needing reminders`);

    const emailPromises = [];
    const smsPromises = [];

    for (const appointment of appointments || []) {
      // Fetch patient profile with phone
      const { data: patientProfile } = await supabaseClient
        .from("profiles")
        .select("full_name, email, phone")
        .eq("id", appointment.patient_id)
        .single();

      // Fetch doctor profile with phone
      const { data: doctorProfile } = await supabaseClient
        .from("profiles")
        .select("full_name, email, phone")
        .eq("id", appointment.doctor_id)
        .single();

      const scheduledDate = new Date(appointment.scheduled_at);
      const formattedDate = scheduledDate.toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });
      const formattedTime = scheduledDate.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });

      // Send reminder email to patient
      if (patientProfile?.email) {
        console.log(`Sending reminder email to patient: ${patientProfile.email}`);
        emailPromises.push(
          resend.emails.send({
            from: "HelloDoc <onboarding@resend.dev>",
            to: [patientProfile.email],
            subject: "Reminder: Your Appointment is Starting Soon!",
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h1 style="color: #f59e0b;">⏰ Appointment Reminder</h1>
                <p>Dear ${patientProfile.full_name || "Patient"},</p>
                <p>Your appointment is starting in approximately 10 minutes!</p>
                <div style="background-color: #fef3c7; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #f59e0b;">
                  <p><strong>Doctor:</strong> Dr. ${doctorProfile?.full_name || "Doctor"}</p>
                  <p><strong>Date:</strong> ${formattedDate}</p>
                  <p><strong>Time:</strong> ${formattedTime}</p>
                </div>
                <p style="font-size: 16px;"><strong>Please log in to HelloDoc now to join your video consultation.</strong></p>
                <p>Best regards,<br>The HelloDoc Team</p>
              </div>
            `,
          })
        );
      }

      // Send reminder SMS to patient
      if (patientProfile?.phone) {
        console.log(`Sending reminder SMS to patient: ${patientProfile.phone}`);
        smsPromises.push(
          sendSMS(
            patientProfile.phone,
            `HelloDoc: Your appointment with Dr. ${doctorProfile?.full_name || "Doctor"} starts in ~10 min at ${formattedTime}! Log in now to join.`
          )
        );
      }

      // Send reminder email to doctor
      if (doctorProfile?.email) {
        console.log(`Sending reminder email to doctor: ${doctorProfile.email}`);
        emailPromises.push(
          resend.emails.send({
            from: "HelloDoc <onboarding@resend.dev>",
            to: [doctorProfile.email],
            subject: "Reminder: Patient Consultation Starting Soon!",
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h1 style="color: #f59e0b;">⏰ Appointment Reminder</h1>
                <p>Dear Dr. ${doctorProfile.full_name || "Doctor"},</p>
                <p>You have a patient consultation starting in approximately 10 minutes!</p>
                <div style="background-color: #fef3c7; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #f59e0b;">
                  <p><strong>Patient:</strong> ${patientProfile?.full_name || "Patient"}</p>
                  <p><strong>Date:</strong> ${formattedDate}</p>
                  <p><strong>Time:</strong> ${formattedTime}</p>
                  <p><strong>Health Issue:</strong> ${appointment.health_issue}</p>
                </div>
                <p style="font-size: 16px;"><strong>Please log in to HelloDoc now to start the video consultation.</strong></p>
                <p>Best regards,<br>The HelloDoc Team</p>
              </div>
            `,
          })
        );
      }

      // Send reminder SMS to doctor
      if (doctorProfile?.phone) {
        console.log(`Sending reminder SMS to doctor: ${doctorProfile.phone}`);
        smsPromises.push(
          sendSMS(
            doctorProfile.phone,
            `HelloDoc: Consultation with ${patientProfile?.full_name || "Patient"} starts in ~10 min at ${formattedTime}! Log in now.`
          )
        );
      }
    }

    const [emailResults, smsResults] = await Promise.all([
      Promise.all(emailPromises),
      Promise.all(smsPromises),
    ]);

    console.log(`Successfully sent ${emailResults.length} reminder emails and ${smsResults.filter(r => r !== null).length} SMS`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        appointmentsProcessed: appointments?.length || 0,
        emailsSent: emailResults.length,
        smsSent: smsResults.filter(r => r !== null).length
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error in check-appointment-reminders function:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
