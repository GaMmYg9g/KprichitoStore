/* ==========================================
   KPRICHITO - CONEXIÓN CON SUPABASE
   ========================================== */

// Sustituye estos valores por los de tu proyecto.
const SUPABASE_URL = "https://oblcntydmbrwxoytxtcd.supabase.co/rest/v1/";
const SUPABASE_KEY = "sb_publishable_8vEzo2Mxy9IDSeT_3uXxsg_Kxutd5Hm";

// Comprobar que Supabase está cargado.
if (!window.supabase) {
    console.error("No se pudo cargar Supabase.");
}

// Crear cliente de conexión.
const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);
