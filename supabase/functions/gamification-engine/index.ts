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
  source_id?: string;
  description?: string;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body: XPEventPayload = await req.json();

    const { user_id, amount, source_type, source_id, description } = body;

    const { data, error } = await supabase.rpc("add_xp_to_user", {
      p_user_id: user_id,
      p_amount: amount,
      p_source_type: source_type,
      p_source_id: source_id ?? null,
      p_description: description ?? "",
    });

    if (error) {
      throw error;
    }

    const result = data[0];

    if (result.new_xp >= 1000) {
      const { data: ach } = await supabase
        .from("achievements")
        .select("id")
        .eq("code", "XP_1000")
        .single();

      if (ach) {
        await supabase.from("user_achievements").insert({
          user_id,
          achievement_id: ach.id,
        });
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        user_id,
        xp_added: amount,
        new_total_xp: result.new_xp,
        current_level: result.new_level,
        leveled_up: result.leveled_up,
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
