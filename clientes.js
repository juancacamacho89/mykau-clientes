// ═══════════ MYKAU CLIENTES · capa del ID oculto ═══════════
// La base de clientes guarda cada vaca con un ID interno = código del cliente + número (ej. Andrew404).
// La app (copia de Mykau) solo conoce el número (404). Esta capa se pone entre la app y Supabase:
//   · al LEER: quita el código del cliente (Andrew404 → 404)
//   · al ESCRIBIR o FILTRAR: lo pone (404 → Andrew404), con el cliente de la finca abierta
//   · si el usuario tiene fincas de varios clientes (Juan), solo deja ver las del cliente escogido
// También esconde los módulos que todavía no van para clientes.
(function () {
  "use strict";
  const realFetch = window.fetch.bind(window);
  const COW_KEYS = ["cow_id", "dam"];                 // columnas que guardan un ID de vaca
  const RPC_KEYS = ["p_cow", "cid"];                   // parámetros de funciones con un ID de vaca
  const ID_TABLES = ["cows", "cow_merit"];           // tablas/vistas donde "id" es el ID de la vaca (cow_merit: índice de Vida productiva)
  // tablas que se filtran por finca cuando el usuario tiene varios clientes
  const FARM_TABLES = ["user_farm_access", "farm_lists", "farm_settings", "daily_milk", "lot_feed", "cow_plans",
    "treatments_cow", "repro_checks", "cow_mastitis", "mastitis_checks", "app_event_log", "cow_pen_history", "cows", "semen_tanks", "semen_stock"];
  // módulos que SÍ se ven en la app de clientes (permisos de app_profiles)
  const ALLOW = new Set(["chequeo", "chequeo_tratamientos", "chequeo_resultados",
    "pesaje_registrar", "pesaje_totales", "diaria_registrar", "diaria_totales", "diaria_resumen",
    // 24/11/2026: módulos que funcionan con las tablas que ya tiene la base de clientes
    "registros_ver", "registros_todos", "listas_ver", "pesot_registrar", "generador_ver",   // registros_todos: ver y corregir los de todos (01/12/2026)
    // Reportes: solo Reproducción e IA y toros (resumen de fertilidad: SQL/clientes/06_reporte_fertilidad_clientes.sql)
    "reporte_ver", "produccion_ver",   // 01/12/2026: Reportes → Producción (sale de Leche diaria)
    // 26/11/2026: Suplementación (ración de concentrado por finca en ☰ Configuración → Ración; tabla cow_concentrate en 07_modulos_clientes.sql)
    "racion_ver", "racion_registrar",
    // 30/11/2026: Toros y semen (inventario por termo; el servicio descuenta la pajilla: SQL/clientes/14_semen_clientes.sql)
    "toros_ver", "toros_registrar",
    // 16/12/2026: Mastitis (solo chequeo y formular tratamientos, sin inventario; SQL/clientes/23_mastitis_clientes.sql)
    "mastitis_vigilar", "mastitis_registrar", "mastitis_historial",
    // 17/12/2026: Neumonía terneras (Historial y Registrar ecografías; sin Tratamientos ni Dashboard). Arranca apagado: solo FPena y ACarmona
    "terneras_historial", "terneras_vigilar", "terneras_registrar"]);
  // módulos que solo ve Juan (Admin Principal) hasta que él los prenda a un perfil en ☰ Usuarios y permisos
  // (sin el "permiso parecido" de Mykau: el perfil tiene que tener ESE permiso). 26/11/2026: Suplementación
  const EXPLICIT = new Set(["racion_ver", "racion_registrar"]);
  const mkcExplicit = k => { try { return myProfile === "Admin Principal" || ["R", "V"].includes(perms[k]) && (k !== "racion_registrar" || perms[k] === "R"); } catch (e) { return false; } };
  const DENY = new Set([]);                           // fotos: activas desde el 24/11/2026 (SQL/clientes/05_fotos_clientes.sql)

  // módulos que se prenden / apagan por cliente (☰ Configuración → 🧩 Módulos; clients.modules). Mis vacas siempre va.
  const MODS = [["chequeo", "🩺 Chequeo repro", /^chequeo/], ["pesaje", "🥛 Pesaje de leche", /^pesaje_/], ["diaria", "🥛 Leche diaria", /^diaria_/],
    ["racion", "🌾 Suplementación", /^racion_/], ["listas", "📋 Listas de trabajo", /^listas_ver$/], ["generador", "🧾 Generador de listas", /^generador_ver$/],
    ["pesot", "⚖️ Pesaje terneras", /^pesot_/], ["reporte", "📊 Reportes", /^(reporte_ver|produccion_ver)$/], ["registros", "🗂️ Registros", /^registros_ver$/],
    ["toros", "🐂 Toros y semen", /^toros_/], ["mastitis", "🩺 Mastitis", /^mastitis_/], ["terneras", "🫁 Neumonía terneras", /^terneras_/]];
  // módulos que arrancan APAGADOS: solo los ve el cliente que Juan prenda en ☰ Configuración → 🧩 Módulos (clients.modules[m] = true)
  const DEF_OFF = ["terneras"];
  let modsOf = {};                                     // cliente → { módulo: false }
  const modOf = k => (MODS.find(m => m[2].test(k)) || [])[0];
  const modOff = k => { const m = modOf(k), v = (modsOf[MKC.client] || {})[m]; return !!m && (DEF_OFF.includes(m) ? v !== true : v === false); };
  const isBoss = () => { try { return myProfile === "Admin Principal"; } catch (e) { return false; } };
  const MKC = window.MKC = {
    MODS, DEF_OFF,
    setMods: (cl, m) => { modsOf[cl] = m || {}; },
    // en el Inicio, a Juan le marca "apagado" lo que el cliente no ve
    markHome: () => { document.querySelectorAll(".apps [data-perm]").forEach(el => {
      const off = el.dataset.perm.split(" ").every(k => !modOf(k) || modOff(k)) && el.dataset.perm.split(" ").some(modOf);
      let tag = el.querySelector(".mkc-off");
      if (off && !tag){ tag = document.createElement("i"); tag.className = "mkc-off"; tag.textContent = "apagado";
        tag.style.cssText = "position:absolute;top:2px;left:50%;transform:translateX(-50%);font-size:10px;font-style:normal;background:#888;color:#fff;border-radius:6px;padding:0 5px";
        el.style.position = "relative"; el.appendChild(tag); }
      if (!off && tag) tag.remove(); }); },
    client: MKLS.getItem("mkClient") || "",   // código del cliente activo
    clients: [],                                       // clientes a los que entra este usuario
    farmClient: {},                                    // finca → cliente
    clientName: {},                                    // cliente → nombre (clients.name)
    abc: MKLS.getItem("kbLetters") === "1",   // el cliente tiene vacas con letras en el número → botón ABC en los buscadores
    ok: k => !DENY.has(k) && (ALLOW.has(k) || /^vacas_/.test(k)) && (!EXPLICIT.has(k) || mkcExplicit(k)) && (isBoss() || !modOff(k)),
  };

  let mapAuth = null, mapPromise = null;
  // carga (una vez por sesión) de qué cliente es cada finca que el usuario puede ver
  function loadMap(headers) {
    const auth = headers.get("Authorization") || "";
    if (mapPromise && auth === mapAuth) return mapPromise;
    mapAuth = auth;
    const h = new Headers({ apikey: headers.get("apikey") || "", Authorization: auth, Accept: "application/json" });
    mapPromise = realFetch(window.APP_CONFIG.SUPABASE_URL + "/rest/v1/farms?select=id,client,name&order=name", { headers: h })
      .then(r => { if (!r.ok) throw new Error("fincas " + r.status); return r.json(); })
      .then(rows => {
        MKC.mapErr = false;
        // sin sesión (pantalla de entrar) la lista llega vacía: NO se suelta el cliente escogido. Antes se borraba y al entrar
        // quedaba el primero en orden alfabético, con las listas del otro cliente guardadas en el celular (Juan 29/12/2026)
        if (!(rows || []).length) return MKC;
        MKC.farmClient = Object.fromEntries((rows || []).map(f => [f.id, f.client]));
        MKC.farmName = Object.fromEntries((rows || []).map(f => [f.id, f.name]));
        realFetch(window.APP_CONFIG.SUPABASE_URL + "/rest/v1/clients?select=code,name,modules", { headers: h }).then(r => r.ok ? r.json() : [])
          .then(cl => { modsOf = Object.fromEntries((cl || []).map(x => [x.code, x.modules || {}]));
            MKC.clientName = Object.fromEntries((cl || []).map(x => [x.code, x.name || x.code])); drawPicker(); try { if (typeof renderHome === "function" && !document.getElementById("tabInicio")?.classList.contains("hidden")) renderHome(); } catch (e) {} })
          .catch(() => {});
        MKC.clients = [...new Set((rows || []).map(f => f.client).filter(Boolean))].sort();
        if (!MKC.clients.includes(MKC.client)) MKC.client = MKC.clients[0] || "";
        MKLS.setItem("mkClient", MKC.client);
        if (ownStore()) return new Promise(() => {});        // había datos de otro cliente en el celular: se limpió y se recarga
        drawPicker(); drawFarmBox();
        // ¿alguna vaca del cliente tiene letras en el número (ej. A01, 208-A)? → botón ABC en todos los buscadores (Juan 16/12/2026)
        if (MKC.client && navigator.onLine)
          realFetch(window.APP_CONFIG.SUPABASE_URL + "/rest/v1/cows?select=id&limit=1&id=" + encodeURIComponent("match.^" + MKC.client + ".*[A-Za-z]"), { headers: h })
            .then(r => r.ok ? r.json() : null)
            .then(j => { if (!Array.isArray(j)) return; MKC.abc = j.length > 0; MKLS.setItem("kbLetters", MKC.abc ? "1" : "0");
              try { MKC.kbSync && MKC.kbSync(); } catch (e) {} })
            .catch(() => {});
        return MKC;
      })
      .catch(() => { mapPromise = null; MKC.mapErr = true; return MKC; });
    return mapPromise;
  }

  // ── Lo guardado en el celular es de UN cliente (mkDataOf). Al pasar a otro (Juan 29/12/2026: INZA y La Bendición se cruzaban):
  //    · las copias (listas, vacas, fincas) se borran y se vuelven a bajar
  //    · lo que falta por subir o quedó a medias se aparta con su cliente (mkPend) y vuelve cuando se escoge ese cliente
  const jp = (k, d) => { try { const v = JSON.parse(MKLS.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  function clientOfItem(x, owner) {
    let f = null;
    if (typeof x === "string") f = (/^[a-z]+:(\d+)/i.exec(x) || [])[1];
    else if (x && typeof x === "object") f = x.farm ?? x.farm_id ?? x.t?.farm_id ?? x.row?.farm_id ?? x.rows?.[0]?.farm_id;
    return (f != null && MKC.farmClient[f]) || owner;
  }
  function setStoreTo(code, owner) {
    const pend = jp("mkPend", {}), keep = {};
    const slot = c => pend[c] = pend[c] || { box: {}, keys: {} };
    for (const k of MKLS.keys()) {
      if (/^sb-/.test(k)) { keep[k] = MKLS.getItem(k); continue; }
      const v = jp(k, null);
      if (/Outbox$/.test(k) && Array.isArray(v)) for (const x of v) {
        const s = slot(clientOfItem(x, owner)); (s.box[k] = s.box[k] || []).push(x);
        if (typeof x === "string" && MKLS.getItem(x) != null) s.keys[x] = MKLS.getItem(x);
      }
      else if (v && typeof v === "object" && v.dirty) slot(clientOfItem(k, owner)).keys[k] = MKLS.getItem(k);
    }
    const back = pend[code]; delete pend[code];
    if (back) { for (const k in back.keys) keep[k] = back.keys[k]; for (const k in back.box) keep[k] = JSON.stringify(back.box[k]); }
    if (Object.keys(pend).length) keep.mkPend = JSON.stringify(pend);
    keep.mkClient = code; keep.mkDataOf = code;
    for (const k of ["mkHideFarms", "perms", "profile", "myName"]) if (MKLS.getItem(k) != null) keep[k] = MKLS.getItem(k);
    MKLS.clear(); for (const k in keep) MKLS.setItem(k, keep[k]);
  }
  // true = lo guardado era de otro cliente: ya se limpió y la página se está recargando
  function ownStore() {
    const own = MKLS.getItem("mkDataOf");
    if (!MKC.client || own === MKC.client) return false;
    if (!own && MKC.clients.length < 2) { MKLS.setItem("mkDataOf", MKC.client); return false; }
    try { setStoreTo(MKC.client, own || MKC.client); } catch (e) { return false; }
    if (MKLS.getItem("mkDataOf") !== MKC.client) return false;   // memoria llena o bloqueada: no entrar en un ciclo de recargas
    location.reload(); return true;
  }
  // fincas del cliente activo · las que la persona escogió NO ver en ☰ → "🏡 Fincas que veo" (en este celular; Juan 27/11/2026)
  const clientFarms = () => Object.keys(MKC.farmClient).filter(f => MKC.farmClient[f] === MKC.client);
  const hideFarms = () => { try { return new Set(JSON.parse(MKLS.getItem("mkHideFarms") || "[]").map(String)); } catch (e) { return new Set(); } };
  const myFarmIds = () => { const all = clientFarms(), h = hideFarms(), v = all.filter(f => !h.has(String(f))); return v.length ? v : all; };
  const farmsHidden = () => myFarmIds().length < clientFarms().length;
  const pre = () => MKC.client;
  const add = v => (typeof v === "string" || typeof v === "number") && String(v) !== "" && pre() && !String(v).startsWith(pre()) ? pre() + String(v).toUpperCase() : v;
  const strip = v => typeof v === "string" && pre() && v.startsWith(pre()) && v.length > pre().length ? v.slice(pre().length) : v;

  // ── filtros de la URL (cow_id=eq.404 → cow_id=eq.Andrew404) ──
  function fixFilter(val) {
    const m = /^(not\.)?(eq|neq|like|ilike|in)\.(.*)$/s.exec(val);
    if (!m) return val;
    const [, not = "", op, rest] = m;
    if (op === "in") {
      const inner = rest.replace(/^\(|\)$/g, "");
      const items = inner.match(/"(?:[^"\\]|\\.)*"|[^,]+/g) || [];
      return `${not}in.(${items.map(it => {
        const q = it.startsWith('"'), raw = q ? it.slice(1, -1) : it;
        const v = add(raw); return q ? `"${v}"` : `"${v}"`;
      }).join(",")})`;
    }
    if ((op === "like" || op === "ilike") && /^[%*]/.test(rest)) return val;   // búsqueda "contiene": se deja igual
    return `${not}${op}.${add(rest)}`;
  }
  // mastitis: la llave "app:<vaca>|fecha|tipo" lleva el código del cliente (app:CRojas540|…) para que dos clientes con el
  // mismo número de vaca no se pisen (Juan 16/12/2026)
  const mkNk = v => /^app:/.test(v) ? "app:" + add(v.slice(4)) : v;
  function fixOr(val) {   // or=(cow_id.eq.404,...)
    return val.replace(/\b(cow_id|dam)\.(eq|neq)\.([^,()]+)/g, (_, k, op, v) => `${k}.${op}.${add(v)}`)
              .replace(/\b(cow_id|dam)\.in\.\(([^)]*)\)/g, (_, k, l) => `${k}.in.(${l.split(",").map(x => add(x.replace(/"/g, ""))).join(",")})`);
  }
  // ── cuerpo JSON al escribir ──
  function fixBody(obj, table, rpc) {
    if (Array.isArray(obj)) return obj.map(o => fixBody(o, table, rpc));
    if (!obj || typeof obj !== "object") return obj;
    const o = { ...obj };
    for (const k of COW_KEYS) if (k in o && o[k] != null) o[k] = add(o[k]);
    if (table === "cows" && o.id != null) o.id = add(o.id);
    if (table === "cow_mastitis" && typeof o.natural_key === "string") o.natural_key = mkNk(o.natural_key);
    if (rpc) for (const k of RPC_KEYS) if (k in o && o[k] != null) o[k] = add(o[k]);
    return o;
  }
  // ── respuesta: quita el código del cliente ──
  function fixResp(x, cowRow) {
    if (Array.isArray(x)) return x.map(r => fixResp(r, cowRow));
    if (!x || typeof x !== "object") return x;
    for (const k of Object.keys(x)) {
      const v = x[k];
      if (COW_KEYS.includes(k)) x[k] = strip(v);
      else if (k === "id" && cowRow) x[k] = strip(v);
      else if (k === "cows" && v && typeof v === "object") x[k] = fixResp(v, true);   // embebido: cows(...)
      else if (k !== "details" && v && typeof v === "object") x[k] = fixResp(v, false);
    }
    return x;
  }

  // fotos: en Storage cada foto va en la carpeta de la vaca con su ID interno (404/… → Andrew404/…),
  // así las reglas de la base saben de qué finca es. En la ficha (photo_path) queda como la ve la app.
  const fixPath = p => { const i = p.indexOf("/"); return i > 0 ? add(decodeURIComponent(p.slice(0, i))) + p.slice(i) : p; };
  async function fixStorage(url, init) {
    await loadMap(new Headers(init.headers || {}));
    if (!pre()) return realFetch(url.toString(), init);
    const m = url.pathname.match(/^(.*\/storage\/v1\/object\/(?:sign\/|public\/|authenticated\/)?cow-photos\/)(.+)$/);
    if (m) url.pathname = m[1] + fixPath(m[2]);
    let body = init.body;
    if (typeof body === "string" && body) {
      try {
        const o = JSON.parse(body);
        if (Array.isArray(o.paths)) o.paths = o.paths.map(fixPath);          // createSignedUrls
        if (Array.isArray(o.prefixes)) o.prefixes = o.prefixes.map(fixPath);  // remove
        body = JSON.stringify(o);
      } catch (e) { /* no era JSON (la foto) */ }
    }
    const res = await realFetch(url.toString(), { ...init, body });
    const ct = res.headers.get("Content-Type") || "";
    if (!/json/i.test(ct)) return res;
    // respuesta de createSignedUrls: devuelve "path" como lo pidió la app
    const txt = await res.text();
    let fixed = txt;
    try { const j = JSON.parse(txt); if (Array.isArray(j)) j.forEach(x => { if (x && typeof x.path === "string") x.path = strip(x.path); }); fixed = JSON.stringify(j); } catch (e) { /* igual */ }
    const h2 = new Headers(res.headers); h2.delete("Content-Length"); h2.delete("Content-Encoding");
    return new Response(fixed, { status: res.status, statusText: res.statusText, headers: h2 });
  }

  MKC.fetch = async function (input, init = {}) {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (/\/storage\/v1\/object\//.test(url.pathname) && /cow-photos/.test(url.pathname)) return fixStorage(url, init);
    const m = url.pathname.match(/\/rest\/v1\/(rpc\/)?([A-Za-z0-9_]+)/);
    if (!m) return realFetch(input, init);
    const rpc = !!m[1], table = m[2];
    const headers = new Headers(init.headers || (typeof input !== "string" ? input.headers : undefined));
    if (table !== "farms" || rpc || url.searchParams.get("select") !== "id,client") await loadMap(headers);
    // no se sabe de qué cliente es (falló la lista de fincas): mejor "sin datos" que mostrar los de otro
    if (!pre() && MKC.mapErr && !rpc && !["farms", "app_users", "app_profiles"].includes(table))
      return new Response(JSON.stringify({ message: "No se pudo leer la lista de fincas. Revisa la señal." }), { status: 503, headers: { "Content-Type": "application/json" } });
    if (!pre()) return realFetch(input, init);
    const method = (init.method || "GET").toUpperCase();

    // filtros
    const sp = url.searchParams, out = new URLSearchParams();
    for (const [k, v] of sp) {
      if (COW_KEYS.includes(k) || (k === "id" && ID_TABLES.includes(table))) out.append(k, fixFilter(v));
      else if (k === "natural_key" && table === "cow_mastitis" && /^eq\.app:/.test(v)) out.append(k, "eq." + mkNk(v.slice(3)));
      else if (k === "or" || k === "and") out.append(k, fixOr(v));
      else out.append(k, v);
    }
    // solo lo del cliente activo (para Juan, que entra a fincas de varios clientes)
    // ☰ Usuarios y permisos pide las fincas con select=id,name,client: ahí van TODAS (de todos los clientes), con el
    // cliente al lado del nombre, para que no se crucen al dar permisos (Juan 14/12/2026)
    const allFarms = table === "farms" && !rpc && sp.get("select") === "id,name,client";
    if (!rpc && !allFarms && (MKC.clients.length > 1 || farmsHidden())) {
      const ids = myFarmIds();
      if (table === "farms") out.append("id", `in.(${ids.join(",")})`);
      else if (FARM_TABLES.includes(table) && ["GET", "HEAD"].includes(method)) out.append("farm_id", `in.(${ids.join(",")})`);
      if (["cow_events", "cow_milk", "cow_concentrate"].includes(table) && ["GET", "HEAD"].includes(method)) out.append("cow_id", `like.${pre()}*`);
    }
    // la base también recorta por este cliente TODAS las tablas y reportes (SQL/clientes/35_separar_clientes.sql · Juan 29/12/2026).
    // No va en ☰ Usuarios y permisos, que administra las fincas de todos los clientes
    if (!allFarms && !/^app_users/.test(table)) headers.set("x-mk-client", pre());
    // toros: cada cliente tiene su propia lista (SQL/clientes/22_toros_por_cliente.sql · Juan 14/12/2026)
    if (table === "bulls" && !rpc && method !== "POST") out.append("client", `eq.${pre()}`);
    url.search = out.toString();

    let body = init.body;
    if (typeof body === "string" && body && /json/i.test(headers.get("Content-Type") || "json")) {
      try {
        let o = fixBody(JSON.parse(body), table, rpc);
        if (table === "bulls" && !rpc && method === "POST") o = Array.isArray(o) ? o.map(x => ({ ...x, client: pre() })) : { ...o, client: pre() };
        body = JSON.stringify(o);
      } catch (e) { /* no era JSON */ }
    }
    const res = await realFetch(url.toString(), { ...init, headers, body });
    const ct = res.headers.get("Content-Type") || "";
    if (!/json/i.test(ct) || res.status === 204) return res;
    const txt = await res.text();
    let fixed = txt;
    try {
      let j = fixResp(JSON.parse(txt), ID_TABLES.includes(table) && !rpc);
      if (allFarms && Array.isArray(j) && MKC.clients.length > 1)
        j = j.map(f => ({ ...f, name: `${f.name} · ${MKC.clientName[f.client] || f.client || "sin cliente"}` }))
             .sort((a, b) => String(a.client).localeCompare(String(b.client)) || a.id - b.id);
      fixed = JSON.stringify(j);
    } catch (e) { /* se deja igual */ }
    const h2 = new Headers(res.headers); h2.delete("Content-Length"); h2.delete("Content-Encoding");
    return new Response(fixed, { status: res.status, statusText: res.statusText, headers: h2 });
  };

  // ☰ menú → "🏡 Fincas que veo": prender / apagar las fincas que esta persona ve en este celular (si tiene 2 o más del cliente)
  MKC.menuNeeded = () => clientFarms().length > 1;
  // cambia de cliente: se borra lo guardado en el celular (era del cliente anterior) y se recarga
  // (lo que falta por subir se aparta y vuelve al escoger otra vez ese cliente)
  function switchClient(code) {
    setStoreTo(code, MKC.client); location.hash = ""; location.reload();
  }
  const clientLabel = c => (MKC.clientName[c] || c).replace(/[<>&]/g, "");
  MKC.drawFarmBox = () => drawFarmBox();
  function drawFarmBox() {
    const put = () => {
      const list = document.querySelector("#drawer .dw-list"); if (!list) return;
      let box = document.getElementById("mkcFarmBox");
      const fs = clientFarms();
      if (fs.length < 2) { box?.remove(); return; }
      if (!box) {
        box = document.createElement("div"); box.id = "mkcFarmBox"; box.style.cssText = "padding:10px 14px;border-top:1px solid var(--line)";
        box.addEventListener("change", e => {
          const t = e.target.closest("[data-mkcfarm]"); if (!t) return;
          const h = hideFarms(); t.checked ? h.delete(t.dataset.mkcfarm) : h.add(t.dataset.mkcfarm);
          if (fs.every(f => h.has(String(f)))) { t.checked = true; return alert("Deja al menos una finca prendida"); }
          MKLS.setItem("mkHideFarms", JSON.stringify([...h]));
          // lo guardado en el celular era con las fincas anteriores: se vuelve a bajar
          setStoreTo(MKC.client, MKC.client);   // sin perder lo que falta por subir
          location.hash = ""; location.reload();
        });
        list.appendChild(box);
      }
      const h = hideFarms();
      box.innerHTML = `<b>🏡 Fincas que veo</b><div class="sub" style="margin:2px 0 6px">Solo en este celular. Apaga las que no quieres ver ahora.</div>`
        + fs.map(f => `<label style="display:flex;gap:10px;align-items:center;padding:6px 0;color:var(--ink)"><input type="checkbox" data-mkcfarm="${f}" ${h.has(String(f)) ? "" : "checked"} style="width:22px;height:22px">${(MKC.farmName[f] || "Finca " + f).replace(/[<>&]/g, "")}</label>`).join("");
      try { if (MKC.menuNeeded()) document.getElementById("menuBtn")?.classList.remove("hidden"); } catch (e) {}
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", put); else put();
  }

  // selector de cliente (solo si el usuario entra a fincas de más de un cliente)
  function drawPicker() {
    const put = () => {
      const hdr = document.querySelector("#tabInicio header .brand > div");
      if (!hdr) return;
      let sel = document.getElementById("mkcSel");
      if (MKC.clients.length < 2) { sel?.remove(); return; }
      if (!sel) {
        sel = document.createElement("select"); sel.id = "mkcSel";
        sel.style.cssText = "margin-top:4px;padding:4px 8px;font-size:13px;width:auto;border-radius:8px";
        sel.addEventListener("change", () => switchClient(sel.value));
        hdr.appendChild(sel);
      }
      sel.innerHTML = MKC.clients.map(c => `<option value="${c}" ${c === MKC.client ? "selected" : ""}>Cliente: ${clientLabel(c)}</option>`).join("");
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", put); else put();
  }

  // lo que no va en la versión de clientes
  const st = document.createElement("style");
  st.textContent = `[data-dw-bn]{display:none!important}
    .brand img,.brand-login img{background:#0b367a!important}   /* logo azul: Mykau Clientes (la Mykau de El Recodo / La Isla es verde) */
    html:root{--accent:#1f5fbf;--soft:#eef3fb}   /* botones, menús y pestañas en azul (html:root gana al :root de la app) */
    @media (prefers-color-scheme: dark){ html:root:not([data-theme="light"]){--accent:#5b9bff;--soft:#1b2433} }
    html:root[data-theme="dark"]{--accent:#5b9bff;--soft:#1b2433}`;
  (document.head || document.documentElement).appendChild(st);
})();
