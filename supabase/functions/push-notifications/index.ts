import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface PushNotificationPayload {
  user_id: string;
  title: string;
  body: string;
  type: string;
  data?: Record<string, any>;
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
    const fcmServerKey = Deno.env.get("FIREBASE_FCM_SERVER_KEY") ?? "";

    // Resolve the caller from the JWT — never trust the body's user_id.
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

    const payload: PushNotificationPayload = await req.json();

    // Self-only: notifications may only target the authenticated caller.
    if (payload.user_id !== user.id) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { title, body, type, data = {} } = payload;

    await auth.from("notifications").insert({
      user_id: user.id,
      title,
      body,
      type,
      data,
    });

    const { data: userDevices } = await auth
      .from("devices")
      .select("fcm_token")
      .eq("user_id", user.id);

    if (!userDevices || userDevices.length === 0) {
      return new Response(JSON.stringify({ status: "stored_in_db_no_device_token" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const tokens = userDevices.map((d: { fcm_token: string }) => d.fcm_token);

    const fcmPayload = {
      registration_ids: tokens,
      notification: {
        title,
        body,
        sound: "default",
      },
      data: {
        type,
        ...data,
      },
    };

    const fcmResponse = await fetch("https://fcm.googleapis.com/fcm/send", {
      method: "POST",
      headers: {
        "Authorization": `key=${fcmServerKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(fcmPayload),
    });

    const fcmResult = await fcmResponse.json();

    return new Response(
      JSON.stringify({
        status: "success",
        dispatched_count: tokens.length,
        fcm_response: fcmResult,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: any) {
    console.error("Push Notification Edge Function Error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
