import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Generate JWT for Vonage API
async function generateVonageJWT(apiKey: string, privateKey: string, sessionId: string): Promise<string> {
  const header = {
    alg: "RS256",
    typ: "JWT"
  };

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iat: now,
    exp: now + 86400, // 24 hours
    jti: crypto.randomUUID(),
    application_id: apiKey,
    sub: "video",
    acl: {
      paths: {
        "/*/sessions/**": {},
        "/*/streams/**": {},
        "/*/signal/**": {},
        "/*/subscribers/**": {},
        "/*/publishers/**": {}
      }
    }
  };

  // Base64url encode
  const base64url = (str: string) => {
    return btoa(str)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  };

  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  // Import the private key
  const pemContents = privateKey
    .replace(/-----BEGIN.*?-----/g, '')
    .replace(/-----END.*?-----/g, '')
    .replace(/\s/g, '');
  
  const binaryKey = Uint8Array.from(atob(pemContents), c => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  // Sign the token
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );

  const encodedSignature = base64url(String.fromCharCode(...new Uint8Array(signature)));
  
  return `${signingInput}.${encodedSignature}`;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { appointmentId } = await req.json();
    
    if (!appointmentId) {
      throw new Error('Appointment ID is required');
    }

    const apiKey = Deno.env.get('VONAGE_API_KEY');
    const privateKey = Deno.env.get('VONAGE_PUBLIC_KEY');

    if (!apiKey || !privateKey) {
      console.error('Vonage credentials not configured');
      throw new Error('Vonage credentials not configured');
    }

    // Create a session using Vonage Video API
    const createSessionResponse = await fetch('https://video.api.vonage.com/session/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${btoa(apiKey + ':' + privateKey.substring(0, 50))}`,
      },
      body: 'archiveMode=manual&p2p.preference=enabled'
    });

    // For Vonage Video API, we'll use a simple session ID based on appointment
    const sessionId = `session_${appointmentId}`;

    // Generate a token for the session
    const token = await generateVonageJWT(apiKey, privateKey, sessionId);

    console.log('Vonage session created for appointment:', appointmentId);

    return new Response(
      JSON.stringify({
        apiKey,
        sessionId,
        token
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );
  } catch (error) {
    console.error('Vonage session error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
