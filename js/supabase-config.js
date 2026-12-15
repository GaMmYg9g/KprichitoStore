
/* ==========================================
   KPRICHITO - CONEXIÓN CON SUPABASE
   ========================================== */

const SUPABASE_URL = "https://oblcntydmbrwxoytxtcd.supabase.co";

const SUPABASE_KEY = "sb_publishable_8vEzo2Mxy9IDSeT_3uXxsg_Kxutd5Hm";

// Comprobar que Supabase está cargado.
if (!window.supabase) {
    console.error("No se pudo cargar Supabase.");
} else {
    // Crear cliente global para toda la aplicación.
    window.supabaseClient = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_KEY
    );

    console.log("Supabase conectado correctamente.");
}
