import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

const SPECIALIZATIONS = [
  'Cardiologist',
  'Dermatologist',
  'Pediatrician',
  'Neurologist',
  'Orthopedic',
  'Psychiatrist',
  'General Physician',
  'Other',
];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { symptoms } = await req.json();
    if (!symptoms || typeof symptoms !== 'string' || symptoms.trim().length < 3) {
      return new Response(JSON.stringify({ error: 'Please describe your symptoms.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
    if (!LOVABLE_API_KEY) throw new Error('LOVABLE_API_KEY not configured');

    const resp = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'google/gemini-3-flash-preview',
        messages: [
          {
            role: 'system',
            content: `You are a medical triage assistant. Given a patient's symptoms, recommend which medical specialization(s) they should consult, ranked from most to least relevant. Only choose from this list: ${SPECIALIZATIONS.join(', ')}. Always include "General Physician" as a fallback if nothing fits well. Provide a brief, friendly explanation (1-2 sentences) and a short, non-diagnostic note that this is not medical advice.`,
          },
          { role: 'user', content: symptoms },
        ],
        tools: [
          {
            type: 'function',
            function: {
              name: 'recommend_doctors',
              description: 'Recommend medical specializations for the patient.',
              parameters: {
                type: 'object',
                properties: {
                  specializations: {
                    type: 'array',
                    description: 'Recommended specializations, ordered best-first.',
                    items: { type: 'string', enum: SPECIALIZATIONS },
                  },
                  explanation: { type: 'string' },
                  urgency: { type: 'string', enum: ['low', 'medium', 'high'] },
                },
                required: ['specializations', 'explanation', 'urgency'],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: 'function', function: { name: 'recommend_doctors' } },
      }),
    });

    if (resp.status === 429) {
      return new Response(JSON.stringify({ error: 'Rate limit hit. Please try again shortly.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (resp.status === 402) {
      return new Response(JSON.stringify({ error: 'AI credits exhausted. Please add credits.' }), {
        status: 402,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (!resp.ok) {
      const t = await resp.text();
      console.error('AI gateway error', resp.status, t);
      return new Response(JSON.stringify({ error: 'AI service error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const data = await resp.json();
    const toolCall = data?.choices?.[0]?.message?.tool_calls?.[0];
    const args = toolCall?.function?.arguments ? JSON.parse(toolCall.function.arguments) : null;

    if (!args) {
      return new Response(JSON.stringify({ error: 'Could not analyze symptoms' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify(args), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
