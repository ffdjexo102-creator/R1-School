import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface XPEventPayload {
  user_id: string;
  amount: number;
  source_type: string;
  source_id: string;
  description?: string;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Missing bearer token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const jwt = authHeader.slice("Bearer ".length);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    // Resolve the caller from the JWT — never trust the request body's
    // user_id. A malformed/expired token is rejected before any side effect.
    const auth = createClient(supabaseUrl, supabaseAnonKey);
    const {
      data: { user },
      error: authError,
    } = await auth.auth.getUser(jwt);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body: XPEventPayload = await req.json();

    // Self-only: this function may only award XP to the authenticated caller.
    if (body.user_id !== user.id) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { amount, source_type, source_id, description } = body;

    if (body.source_id === undefined || body.source_id === null || body.source_id === "") {
      return new Response(JSON.stringify({ error: "source_id is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Delegate to award_xp with the CALLER's scoped client so auth.uid() is
    // the caller and the RPC enforces the amount bounds, the source-type
    // whitelist and per-source idempotency at the database layer.
    const caller = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data, error } = await caller.rpc("award_xp", {
      p_source_type: source_type,
      p_amount: amount,
      p_source_id: source_id,
      p_description: description ?? "",
      p_metadata: { actor: user.id },
    });
    if (error) {
      throw error;
    }

    const result = Array.isArray(data) ? data[0] : data;

    if (result && Number(result.new_xp) >= 1000) {
      const { data: ach } = await auth
        .from("achievements")
        .select("id")
        .eq("code", "XP_1000")
        .single();

      if (ach) {
        await auth.from("user_achievements").insert({
          user_id: user.id,
          achievement_id: ach.id,
        });
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        user_id: user.id,
        xp_added: amount,
        new_total_xp: result?.new_xp ?? 0,
        current_level: result?.new_level ?? 1,
        leveled_up: result?.leveled_up === true,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("Gamification Engine Error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
