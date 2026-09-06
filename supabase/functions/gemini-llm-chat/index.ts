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

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY") ?? Deno.env.get("GOOGLE_API_KEY") ?? "";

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

    // Gemini contents: only user/model roles; system via systemInstruction
    const contents = (history ?? []).map((msg: { role: string; content: string }) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    }));

    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model_name)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;

    const geminiResponse = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "You are the specialized AI Tutor for R1 University. Answer questions accurately, clearly, and concisely to help students learn effectively." }] },
        contents,
        generationConfig: {
          temperature: 0.6,
          topP: 0.95,
          maxOutputTokens: 1024,
        },
      }),
    });

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text();
      console.error("Gemini API Error:", errText);
      return new Response(JSON.stringify({ error: "Failed to communicate with Gemini API", details: errText }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiData = await geminiResponse.json();
    const candidate = aiData.candidates?.[0];
    const assistantContent = candidate?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? "I apologize, I could not process your request.";
    const tokensUsed = aiData.usageMetadata?.totalTokenCount ?? 0;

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
