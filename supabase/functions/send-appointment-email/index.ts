import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface EmailRequest {
  type: "confirmation" | "reminder";
  appointmentId: string;
}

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
  console.log("send-appointment-email function called");

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { type, appointmentId }: EmailRequest = await req.json();
    console.log(`Processing ${type} notification for appointment: ${appointmentId}`);

    // Fetch appointment details
    const { data: appointment, error: appointmentError } = await supabaseClient
      .from("appointments")
      .select("*")
      .eq("id", appointmentId)
      .single();

    if (appointmentError || !appointment) {
      console.error("Error fetching appointment:", appointmentError);
      throw new Error("Appointment not found");
    }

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

    // Fetch doctor specialization
    const { data: doctorDetails } = await supabaseClient
      .from("doctor_profiles")
      .select("specialization")
      .eq("user_id", appointment.doctor_id)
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

    const emailPromises = [];
    const smsPromises = [];

    if (type === "confirmation") {
      // Send confirmation email to patient
      if (patientProfile?.email) {
        console.log(`Sending confirmation email to patient: ${patientProfile.email}`);
        emailPromises.push(
          resend.emails.send({
            from: "HelloDoc <onboarding@resend.dev>",
            to: [patientProfile.email],
            subject: "Your Appointment is Confirmed!",
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h1 style="color: #10b981;">Appointment Confirmed!</h1>
                <p>Dear ${patientProfile.full_name || "Patient"},</p>
                <p>Your appointment has been confirmed by Dr. ${doctorProfile?.full_name || "Doctor"}.</p>
                <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
                  <p><strong>Doctor:</strong> Dr. ${doctorProfile?.full_name || "Doctor"}</p>
                  <p><strong>Specialization:</strong> ${doctorDetails?.specialization || "General"}</p>
                  <p><strong>Date:</strong> ${formattedDate}</p>
                  <p><strong>Time:</strong> ${formattedTime}</p>
                </div>
                <p>Please log in to HelloDoc to join your video consultation at the scheduled time.</p>
                <p>Best regards,<br>The HelloDoc Team</p>
              </div>
            `,
          })
        );
      }

      // Send confirmation SMS to patient
      if (patientProfile?.phone) {
        console.log(`Sending confirmation SMS to patient: ${patientProfile.phone}`);
        smsPromises.push(
          sendSMS(
            patientProfile.phone,
            `HelloDoc: Your appointment with Dr. ${doctorProfile?.full_name || "Doctor"} on ${formattedDate} at ${formattedTime} is confirmed! Log in to HelloDoc to join.`
          )
        );
      }

      // Send confirmation email to doctor
      if (doctorProfile?.email) {
        console.log(`Sending confirmation email to doctor: ${doctorProfile.email}`);
        emailPromises.push(
          resend.emails.send({
            from: "HelloDoc <onboarding@resend.dev>",
            to: [doctorProfile.email],
            subject: "Appointment Confirmed - New Patient Consultation",
            html: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                <h1 style="color: #10b981;">Appointment Confirmed</h1>
                <p>Dear Dr. ${doctorProfile.full_name || "Doctor"},</p>
                <p>You have confirmed an appointment with ${patientProfile?.full_name || "a patient"}.</p>
                <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
                  <p><strong>Patient:</strong> ${patientProfile?.full_name || "Patient"}</p>
                  <p><strong>Date:</strong> ${formattedDate}</p>
                  <p><strong>Time:</strong> ${formattedTime}</p>
                  <p><strong>Health Issue:</strong> ${appointment.health_issue}</p>
                </div>
                <p>Please log in to HelloDoc to join the video consultation at the scheduled time.</p>
                <p>Best regards,<br>The HelloDoc Team</p>
              </div>
            `,
          })
        );
      }

      // Send confirmation SMS to doctor
      if (doctorProfile?.phone) {
        console.log(`Sending confirmation SMS to doctor: ${doctorProfile.phone}`);
        smsPromises.push(
          sendSMS(
            doctorProfile.phone,
            `HelloDoc: Appointment confirmed with ${patientProfile?.full_name || "Patient"} on ${formattedDate} at ${formattedTime}. Health issue: ${appointment.health_issue}`
          )
        );
      }
    } else if (type === "reminder") {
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
                <h1 style="color: #f59e0b;">Appointment Reminder</h1>
                <p>Dear ${patientProfile.full_name || "Patient"},</p>
                <p>This is a friendly reminder that your appointment is starting soon!</p>
                <div style="background-color: #fef3c7; padding: 20px; border-radius: 8px; margin: 20px 0;">
                  <p><strong>Doctor:</strong> Dr. ${doctorProfile?.full_name || "Doctor"}</p>
                  <p><strong>Date:</strong> ${formattedDate}</p>
                  <p><strong>Time:</strong> ${formattedTime}</p>
                </div>
                <p>Please log in to HelloDoc now to join your video consultation.</p>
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
            `HelloDoc Reminder: Your appointment with Dr. ${doctorProfile?.full_name || "Doctor"} starts soon at ${formattedTime}! Log in now to join.`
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
                <h1 style="color: #f59e0b;">Appointment Reminder</h1>
                <p>Dear Dr. ${doctorProfile.full_name || "Doctor"},</p>
                <p>This is a reminder that you have a patient consultation starting soon!</p>
                <div style="background-color: #fef3c7; padding: 20px; border-radius: 8px; margin: 20px 0;">
                  <p><strong>Patient:</strong> ${patientProfile?.full_name || "Patient"}</p>
                  <p><strong>Date:</strong> ${formattedDate}</p>
                  <p><strong>Time:</strong> ${formattedTime}</p>
                  <p><strong>Health Issue:</strong> ${appointment.health_issue}</p>
                </div>
                <p>Please log in to HelloDoc now to join the video consultation.</p>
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
            `HelloDoc Reminder: Consultation with ${patientProfile?.full_name || "Patient"} starts soon at ${formattedTime}! Log in now.`
          )
        );
      }
    }

    const [emailResults, smsResults] = await Promise.all([
      Promise.all(emailPromises),
      Promise.all(smsPromises),
    ]);

    console.log("Emails sent:", emailResults.length);
    console.log("SMS sent:", smsResults.filter(r => r !== null).length);

    return new Response(JSON.stringify({ 
      success: true, 
      emailsSent: emailResults.length,
      smsSent: smsResults.filter(r => r !== null).length
    }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error in send-appointment-email function:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
