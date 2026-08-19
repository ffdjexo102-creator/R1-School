import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ChatRequestPayload {
  conversation_id: string;
  user_message: string;
  model_name?: string;
  course_id?: string;
}

const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "google/gemma-4-26b-a4b-it:free";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const openrouterApiKey = Deno.env.get("OPENROUTER_API_KEY") ?? "";

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized user session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body: ChatRequestPayload = await req.json();
    const { conversation_id, user_message, model_name = DEFAULT_MODEL } = body;

    await supabase.from("ai_messages").insert({
      conversation_id,
      role: "user",
      content: user_message,
    });

    const { data: history } = await supabase
      .from("ai_messages")
      .select("role, content")
      .eq("conversation_id", conversation_id)
      .order("created_at", { ascending: true })
      .limit(10);

    const formattedMessages = (history ?? []).map((msg: { role: string; content: string }) => ({
      role: msg.role,
      content: msg.content,
    }));

    const systemPrompt = {
      role: "system",
      content: "You are the specialized AI Tutor for R1 University. Answer questions accurately, clearly, and concisely to help students learn effectively.",
    };

    const openrouterResponse = await fetch(OPENROUTER_ENDPOINT, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openrouterApiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://r1-university.vercel.app",
        "X-Title": "R1 University",
      },
      body: JSON.stringify({
        model: model_name,
        messages: [systemPrompt, ...formattedMessages],
        temperature: 0.6,
        top_p: 0.95,
        max_tokens: 1024,
        stream: false,
      }),
    });

    if (!openrouterResponse.ok) {
      const errText = await openrouterResponse.text();
      console.error("OpenRouter API Error:", errText);
      return new Response(JSON.stringify({ error: "Failed to communicate with OpenRouter AI API", details: errText }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiData = await openrouterResponse.json();
    const assistantContent = aiData.choices[0]?.message?.content ?? "I apologize, I could not process your request.";
    const tokensUsed = aiData.usage?.total_tokens ?? 0;

    await supabase.from("ai_messages").insert({
      conversation_id,
      role: "assistant",
      content: assistantContent,
      tokens_used: tokensUsed,
    });

    return new Response(
      JSON.stringify({
        conversation_id,
        model: model_name,
        message: assistantContent,
        tokens_used: tokensUsed,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("Edge Function Error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});