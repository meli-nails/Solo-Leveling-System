import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const SUPABASE_URL = "https://vrdvgfgwrdmoldzheefg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_-kmpycDOEtzxYmtG8FKv-w_9ZyGmteK";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);
const money = (cents) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 2 }).format((Number(cents) || 0) / 100);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
let currentUser = null;
let auctions = [];
let authMode = "login";
let realtimeChannel = null;
let authRevision = 0;

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => node.classList.remove("show"), 3200);
}
function setAuthMessage(message, isError = false) {
  $("auth-message").textContent = message;
  $("auth-message").style.color = isError ? "#ff9aa9" : "#ffe09a";
}
function setAuthMode(mode) {
  authMode = mode;
  const recovery = mode === "recovery";
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.hidden = recovery;
    button.classList.toggle("active", button.dataset.mode === mode);
  });
  $("auth-title").textContent = recovery ? "Elegí una nueva contraseña" : mode === "login" ? "Ingresá y participá" : "Creá tu cuenta";
  $("auth-submit").textContent = recovery ? "Guardar contraseña" : mode === "login" ? "Ingresar" : "Crear cuenta";
  $("name-field").hidden = mode !== "signup";
  $("forgot-password").hidden = mode !== "login";
  $("auth-form").elements.password.autocomplete = mode === "login" ? "current-password" : "new-password";
  $("auth-form").elements.email.required = !recovery;
  $("auth-form").elements.email.disabled = recovery;
  $("auth-form").elements.password.value = "";
  setAuthMessage(recovery ? "Ingresá tu nueva contraseña (mínimo 8 caracteres)." : "");
}
function openAuth() { $("auth-modal").hidden = false; setAuthMode("login"); }
function closeAuth() { $("auth-modal").hidden = true; }

async function refreshWallet() {
  if (!currentUser) return;
  const { data, error } = await supabase.from("wallets").select("balance_cents").eq("user_id", currentUser.id).maybeSingle();
  if (error) { console.error("wallet", error); return; }
  $("wallet-balance").textContent = money(data?.balance_cents ?? 0);
}

function openWalletModal() {
  if (!currentUser) { openAuth(); return; }
  $("wallet-modal").hidden = false;
}
function closeWalletModal() { $("wallet-modal").hidden = true; }
async function handleTopupSubmit(event) {
  event.preventDefault();
  if (!currentUser) { closeWalletModal(); openAuth(); return; }
  const formElement = event.currentTarget;
  const submit = $("topup-submit");
  const amount = Number(formElement.elements.amount.value);
  const amountCents = Math.round(amount * 100);
  if (!Number.isFinite(amount) || amountCents < 100000 || amountCents > 50000000) {
    toast("La recarga debe ser entre $1.000 y $500.000.");
    return;
  }
  submit.disabled = true;
  submit.textContent = "Preparando pago…";
  try {
    const idempotencyKey = crypto.randomUUID();
    const { data, error } = await supabase.functions.invoke("mercadopago-topups?action=create", {
      body: { amount_cents: amountCents, idempotency_key: idempotencyKey },
      headers: { "x-idempotency-key": idempotencyKey }
    });
    if (error) throw error;
    if (!data?.checkout_url) throw new Error(data?.error || "No se recibió el enlace de pago.");
    window.location.assign(data.checkout_url);
  } catch (error) {
    console.error("No se pudo iniciar la recarga:", error);
    toast(error.message || "No se pudo iniciar el pago. Intentá nuevamente.");
    submit.disabled = false;
    submit.textContent = "Continuar a Mercado Pago";
  }
}
async function loadProductsForAdmin() {
  if (currentUser?.app_metadata?.role !== "admin") return;
  const { data, error } = await supabase.from("products").select("id,name").order("created_at", { ascending: false });
  if (error) { console.error("No se pudieron cargar los productos para administración:", error); toast("No se pudieron cargar los productos. Revisá los permisos de administrador."); return; }
  $("product-select").innerHTML = data?.length
    ? data.map((product) => `<option value="${product.id}">${escapeHtml(product.name)}</option>`).join("")
    : '<option value="">Primero creá un producto</option>';
}
function formatRemaining(endsAt) {
  const seconds = Math.max(0, Math.floor((new Date(endsAt).getTime() - Date.now()) / 1000));
  const minutes = Math.floor(seconds / 60);
  return { seconds, label: minutes > 0 ? `${String(minutes).padStart(2,"0")}:${String(seconds % 60).padStart(2,"0")}` : `00:${String(seconds).padStart(2,"0")}` };
}
function renderAuctions() {
  const grid = $("auction-grid");
  const visible = auctions.filter((auction) => auction.products && auction.status !== "ended" && formatRemaining(auction.ends_at).seconds > 0);
  $("auction-empty").hidden = visible.length > 0;
  if (!visible.length) { grid.innerHTML = ""; return; }

  const clockIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  grid.innerHTML = visible.map((auction) => {
    const product = auction.products;
    const remaining = auction.ends_at ? formatRemaining(auction.ends_at) : { seconds: 0, label: "—" };
    const live = auction.status === "live" && remaining.seconds > 0;
    const status = live ? "EN VIVO" : auction.status === "ended" || remaining.seconds === 0 ? "FINALIZADA" : "PROGRAMADA";
    const image = product.image_url
      ? `<img src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" loading="lazy">`
      : '<span class="auction-placeholder">Imagen no disponible</span>';
    const bidCount = Number(auction.total_bids || 0);
    const bidCost = money(auction.bid_cost_cents);

    return `<article class="auction-card">
      <div class="auction-image">
        ${image}
        <span class="auction-time ${live ? "" : "ended"}">${clockIcon}<span data-countdown="${auction.id}">${remaining.label}</span></span>
      </div>
      <div class="auction-body">
        <div class="auction-meta"><span>${escapeHtml(product.category || "DESTACADA")}</span><span class="${live ? "status-live" : ""}">${status}</span></div>
        <h3>${escapeHtml(product.name)}</h3>
        <p class="auction-description">${escapeHtml(product.description || "Descubrí esta oportunidad y consultá las condiciones antes de participar.")}</p>
        <div class="auction-numbers">
          <strong>${money(auction.current_price_cents)}</strong>
          <span class="current-bid">${bidCount} ${bidCount === 1 ? "puja registrada" : "pujas registradas"}</span>
        </div>
        ${status === "FINALIZADA" ? `<p class="auction-result">${auction.winner_id ? "Subasta finalizada. Hay un ganador definido." : "Subasta finalizada sin pujas."}</p>` : ""}
        <button class="button bid-button" data-bid="${auction.id}" ${live ? "" : "disabled"}>${live ? "Pujar ahora" : status}</button>
        <p class="bid-cost">Cada puja cuesta <b>${bidCost}</b> y se cobra aunque no ganes.</p>
      </div>
    </article>`;
  }).join("");

  grid.querySelectorAll(".auction-image img").forEach((imageNode) => {
    imageNode.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.className = "auction-placeholder";
      fallback.textContent = "Foto no disponible";
      imageNode.replaceWith(fallback);
    }, { once: true });
  });
}

async function loadAuctions() {
  const { data, error } = await supabase.from("auctions")
    .select("id,status,ends_at,winner_id,current_price_cents,bid_increment_cents,bid_cost_cents,total_bids,products(id,name,description,image_url,category)")
    .in("status", ["scheduled", "live", "ended"]).order("created_at", { ascending: false });
  if (error) {
    console.error("auctions", error);
    $("auction-grid").innerHTML = '<div class="empty-state">No se pudieron cargar las subastas. Intentá recargar la página.</div>';
    return;
  }
  auctions = data || [];
  renderAuctions();
}
async function refreshSession(sessionUser) {
  const revision = ++authRevision;
  let user = null;
  if (sessionUser) {
    const { data, error } = await supabase.auth.getUser();
    if (error) console.error("No se pudo verificar la sesión:", error);
    user = data?.user || null;
  }
  if (revision !== authRevision) return;
  currentUser = user;
  const isAdmin = user?.app_metadata?.role === "admin";
  $("auth-open").hidden = !!user;
  $("signup-open").hidden = !!user;
  $("logout").hidden = !user;
  $("mobile-logout").hidden = !user;
  $("wallet-balance").hidden = !user;
  $("add-balance").hidden = !user;
  $("account-name").hidden = !user;
  $("account-name").textContent = user?.user_metadata?.display_name || user?.email?.split("@")[0] || "";
  $("admin-nav").hidden = !isAdmin;
  $("mobile-admin-nav").hidden = !isAdmin;
  $("admin-shortcut").hidden = !isAdmin;
  $("admin-panel").hidden = !isAdmin;
  if (user) await refreshWallet();
  if (isAdmin) await Promise.all([loadProductsForAdmin(), loadAdminDashboard()]);
  renderAuctions();
}
async function handleAuthSubmit(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");
  const submit = $("auth-submit");
  submit.disabled = true;
  setAuthMessage("Procesando…");
  try {
    if (authMode === "recovery") {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      closeAuth();
      toast("Contraseña actualizada correctamente.");
    } else if (authMode === "signup") {
      const display_name = String(form.get("display_name") || "").trim();
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { display_name }, emailRedirectTo: window.location.origin + window.location.pathname } });
      if (error) throw error;
      setAuthMessage(data.session ? "Cuenta creada. Ya podés participar." : "Registro iniciado. Revisá tu correo y confirmá la dirección para activar tu cuenta.");
      if (data.session) closeAuth();
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      closeAuth(); toast("Sesión iniciada correctamente.");
    }
  } catch (error) { setAuthMessage(error.message || "No se pudo completar el acceso.", true); }
  finally { submit.disabled = false; }
}
async function loadAdminDashboard() {
  if (currentUser?.app_metadata?.role !== "admin") return;
  const [products, auctionRows, bidRows, recentBids] = await Promise.all([
    supabase.from("products").select("id", { count:"exact", head:true }),
    supabase.from("auctions").select("id", { count:"exact", head:true }),
    supabase.from("bids").select("id", { count:"exact", head:true }),
    supabase.from("bids").select("id,auction_id,user_id,bid_number,bid_cost_cents,created_at").order("created_at", { ascending:false }).limit(12)
  ]);
  const errors=[products.error,auctionRows.error,bidRows.error,recentBids.error].filter(Boolean);
  if(errors.length) console.error("admin dashboard",errors);
  $("admin-products-count").textContent = products.count ?? "—";
  $("admin-auctions-count").textContent = auctionRows.count ?? "—";
  $("admin-bids-count").textContent = bidRows.count ?? "—";
  const body=$("admin-bids-body");
  if(recentBids.error){body.innerHTML='<tr><td colspan="5">No se pudo cargar la actividad. Revisá los permisos.</td></tr>';return;}
  if(!recentBids.data?.length){body.innerHTML='<tr><td colspan="5">Todavía no hay pujas registradas.</td></tr>';return;}
  body.innerHTML=recentBids.data.map(bid=>{
    const date=new Intl.DateTimeFormat("es-AR",{dateStyle:"short",timeStyle:"short"}).format(new Date(bid.created_at));
    return `<tr><td>${escapeHtml(date)}</td><td><code>${escapeHtml(bid.auction_id.slice(0,8))}</code></td><td><code>${escapeHtml(bid.user_id.slice(0,8))}</code></td><td>#${Number(bid.bid_number)}</td><td>${money(bid.bid_cost_cents)}</td></tr>`;
  }).join("");
}
async function handleBid(auctionId, button) {
  if (!currentUser) { openAuth(); return; }
  button.disabled = true;
  const original = button.textContent;
  button.textContent = "Registrando puja…";
  try {
    const { data, error } = await supabase.rpc("place_paid_bid", { p_auction_id: auctionId });
    if (error) throw error;
    toast(`¡Puja registrada! Nuevo precio: ${money(data.new_price_cents)}`);
    await Promise.all([loadAuctions(), refreshWallet()]);
  } catch (error) {
    toast(error.message || "No se pudo registrar la puja.");
    button.textContent = original;
    button.disabled = false;
  }
}
async function handleProductCreate(event) {
  event.preventDefault();
  const formElement = event.currentTarget;
  const submitButton = event.submitter || formElement.querySelector('button[type="submit"],button:not([type])');
  if (submitButton) submitButton.disabled = true;
  try {
    const form = new FormData(formElement);
    const payload = { name:String(form.get("name")).trim(), description:String(form.get("description") || "").trim(), image_url:String(form.get("image_url") || "").trim() || null, category:String(form.get("category") || "").trim() || null, is_active:true, created_by:currentUser.id };
    const { data, error } = await supabase.from("products").insert(payload).select("id").single();
    if (error) throw error;
    formElement.reset();
    await loadProductsForAdmin();
    $("product-select").value = data.id;
    toast("Producto creado y publicado.");
  } catch (error) {
    console.error("No se pudo crear el producto:", error);
    toast(error.message || "No se pudo crear el producto.");
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}
async function handleAuctionCreate(event) {
  event.preventDefault();
  const formElement = event.currentTarget;
  const submitButton = event.submitter || formElement.querySelector('button[type="submit"],button:not([type])');
  if (submitButton) submitButton.disabled = true;
  try {
    const form = new FormData(formElement);
    const product_id = String(form.get("product_id") || "");
    const bidCost = Number(form.get("bid_cost"));
    const duration = Number(form.get("duration"));
    if (!product_id || !Number.isFinite(bidCost) || bidCost <= 0 || !Number.isInteger(duration) || duration < 1 || duration > 10080) {
      toast("Revisá el producto, el costo por puja y la duración.");
      return;
    }
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    const { error } = await supabase.from("auctions").insert({ product_id, status:"live", starts_at:startsAt.toISOString(), ends_at:endsAt.toISOString(), starting_price_cents:0, current_price_cents:0, bid_increment_cents:1, bid_cost_cents:Math.round(bidCost*100), bid_extension_seconds:10, created_by:currentUser.id });
    if (error) throw error;
    formElement.reset();
    formElement.elements.duration.value = "60";
    await loadAuctions();
    toast("Subasta publicada.");
    $("subastas").scrollIntoView({ behavior:"smooth" });
  } catch (error) {
    console.error("No se pudo publicar la subasta:", error);
    toast(error.message || "No se pudo publicar la subasta.");
  } finally {
    if (submitButton) submitButton.disabled = false;
  }
}
$("auth-open").addEventListener("click", openAuth);
$("signup-open").addEventListener("click", () => { openAuth(); setAuthMode("signup"); });
$("add-balance").addEventListener("click", openWalletModal);

$("mobile-menu-toggle").addEventListener("click", () => {
  const menu = $("mobile-menu");
  const expanded = $("mobile-menu-toggle").getAttribute("aria-expanded") === "true";
  menu.hidden = expanded;
  $("mobile-menu-toggle").setAttribute("aria-expanded", String(!expanded));
  $("mobile-menu-toggle").setAttribute("aria-label", expanded ? "Abrir menú" : "Cerrar menú");
});
$("mobile-menu").querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
  $("mobile-menu").hidden = true;
  $("mobile-menu-toggle").setAttribute("aria-expanded", "false");
  $("mobile-menu-toggle").setAttribute("aria-label", "Abrir menú");
}));
$("bottom-wallet").addEventListener("click", openWalletModal);
$("bottom-account").addEventListener("click", () => {
  if (!currentUser) { openAuth(); return; }
  toast("Sesión iniciada como " + (currentUser.email || "usuario") + ".");
});
$("how-more").addEventListener("click", () => {
  const details = $("how-details");
  const expanded = !$("how-more").getAttribute("aria-expanded") || $("how-more").getAttribute("aria-expanded") === "false";
  details.hidden = !expanded;
  $("how-more").setAttribute("aria-expanded", String(expanded));
  $("how-more").innerHTML = expanded ? 'Ver menos <span aria-hidden="true">↑</span>' : 'Saber más <span aria-hidden="true">→</span>';
  if (expanded) details.scrollIntoView({ behavior: "smooth", block: "nearest" });
});
$("wallet-close").addEventListener("click", closeWalletModal);
$("wallet-modal").addEventListener("click", (event) => { if (event.target === $("wallet-modal")) closeWalletModal(); });
$("topup-form").addEventListener("submit", handleTopupSubmit);
$("auth-close").addEventListener("click", closeAuth);
$("auth-modal").addEventListener("click", (event) => { if (event.target === $("auth-modal")) closeAuth(); });
document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", () => setAuthMode(button.dataset.mode)));
$("auth-form").addEventListener("submit", handleAuthSubmit);
const signOut = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) toast(error.message); else {
    $("mobile-menu").hidden = true;
    $("mobile-menu-toggle").setAttribute("aria-expanded", "false");
    toast("Sesión cerrada.");
  }
};
$("logout").addEventListener("click", signOut);
$("mobile-logout").addEventListener("click", signOut);
$("auction-grid").addEventListener("click", (event) => { const button = event.target.closest("[data-bid]"); if (button) handleBid(button.dataset.bid, button); });
$("product-form").addEventListener("submit", handleProductCreate);
$("auction-form").addEventListener("submit", handleAuctionCreate);
$("admin-refresh").addEventListener("click", async () => { await Promise.all([loadProductsForAdmin(),loadAdminDashboard()]); toast("Panel actualizado."); });
$("forgot-password").addEventListener("click", async () => {
  const email=String($("auth-form").elements.email.value || "").trim();
  if(!email){setAuthMessage("Ingresá tu correo para enviarte el enlace de recuperación.",true);$("auth-form").elements.email.focus();return;}
  const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+window.location.pathname});
  if(error){setAuthMessage(error.message,true);return;}
  setAuthMessage("Si el correo está registrado, recibirás un enlace para restablecer la contraseña.");
});
$("year").textContent = new Date().getFullYear();

supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    $("auth-modal").hidden = false;
    setAuthMode("recovery");
  }
  queueMicrotask(() => refreshSession(session?.user || null));
});
await loadAuctions();
const topupStatus = new URLSearchParams(window.location.search).get("topup");
if (topupStatus === "success") toast("Estamos verificando tu pago. El saldo se acredita cuando Mercado Pago lo confirma.");
if (topupStatus === "pending") toast("Tu pago está pendiente. El saldo todavía no está disponible.");
if (topupStatus === "failure") toast("El pago no se completó. Tu saldo no fue modificado.");
if (topupStatus) {
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete("topup");
  window.history.replaceState({}, "", cleanUrl);
}
realtimeChannel = supabase.channel("public-auctions").on("postgres_changes", { event:"*", schema:"public", table:"auctions" }, () => loadAuctions()).subscribe();
window.setInterval(() => {
  document.querySelectorAll("[data-countdown]").forEach((node) => {
    const auction = auctions.find((item) => item.id === node.dataset.countdown);
    if (!auction?.ends_at) return;
    const remaining = formatRemaining(auction.ends_at);
    node.textContent = remaining.label;
    if (remaining.seconds <= 0) {
      const button = node.closest(".auction-card")?.querySelector("[data-bid]");
      if (button) { button.disabled = true; button.textContent = "FINALIZADA"; }
    }
  });
}, 1000);
window.addEventListener("beforeunload", () => { if (realtimeChannel) supabase.removeChannel(realtimeChannel); });
