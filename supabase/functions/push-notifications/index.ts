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
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const fcmServerKey = Deno.env.get("FIREBASE_FCM_SERVER_KEY") ?? "";

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const payload: PushNotificationPayload = await req.json();

    const { user_id, title, body, type, data = {} } = payload;

    await supabase.from("notifications").insert({
      user_id,
      title,
      body,
      type,
      data,
    });

    const { data: userDevices } = await supabase
      .from("devices")
      .select("fcm_token")
      .eq("user_id", user_id);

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
