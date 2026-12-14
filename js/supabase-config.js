// ==========================================
// CONEXIÓN DE KPRICHITO CON SUPABASE
// ==========================================

const SUPABASE_URL = "https://oblcntydmbrwxoytxtcd.supabase.co/rest/v1/";
const SUPABASE_KEY = "sb_publishable_8vEzo2Mxy9IDSeT_3uXxsg_Kxutd5Hm";

// Crear conexión
const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);
