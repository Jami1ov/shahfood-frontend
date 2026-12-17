import { useState, useEffect, useRef } from "react";
import { Search, MapPin, Heart, Clock, Star, Home, ShoppingBag, ArrowLeft, Plus, Minus, User, ChevronRight, Filter, CreditCard, Phone, LogOut, CheckCircle, Edit3, X, Navigation, RefreshCw } from "lucide-react";

const P = "#F97316";

const API = import.meta.env.VITE_API_URL || "https://dasturxon-api-68ii.onrender.com";

const api = {
  get: (path) => fetch(API + path).then(r => r.json()),
  post: (path, data, token) => fetch(API + path, {
    method: "POST",
    headers: {"Content-Type":"application/json", ...(token?{Authorization:"Bearer "+token}:{})},
    body: JSON.stringify(data)
  }).then(r => r.json()),
  patch: (path, data, token) => fetch(API + path, {
    method: "PATCH",
    headers: {"Content-Type":"application/json", ...(token?{Authorization:"Bearer "+token}:{})},
    body: JSON.stringify(data)
  }).then(r => r.json()),
  del: (path, token) => fetch(API + path, {
    method: "DELETE",
    headers: {...(token?{Authorization:"Bearer "+token}:{})},
  }).then(r => r.json()),
};

const fmt = n => (Number(n) || 0).toLocaleString("uz-UZ") + " so'm";
const orderStatusText = o => o.stage === 0 ? "Restoran tasdig‘i kutilmoqda" : o.status || ORDER_STAGES[o.stage];
const trackingSteps = ["Buyurtma yuborildi","Tayyorlanmoqda","Tayyor, kuryer kutilmoqda","Kuryer biriktirildi","Kuryer yo'lda","Yetkazildi"];
const trackingStep = o => o.stage===3 ? 5 : o.stage!==2 ? o.stage :
  o.courier_on_route_at || o.status==="Kuryer yo'lda" ? 4 :
  o.courier_telegram_id || o.status==="Kuryer biriktirildi" ? 3 : 2;
const haversine = (lat1,lon1,lat2,lon2) => {
  const R=6371, dLat=(lat2-lat1)*Math.PI/180, dLon=(lon2-lon1)*Math.PI/180;
  const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return +(R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a))).toFixed(1);
};

const SHAHRISABZ = {lat:39.0593, lon:66.8487};

const staffLink = ["#admin","#admin-owner","#admin-courier"].includes(location.hash);
const ORDER_STAGES = ["Qabul qilindi","Tayyorlanmoqda","Kuryer yo'lda","Yetkazildi"];
const STAGE_ICONS = ["✅","👨‍🍳","🛵","🎉"];
const REVIEW_TAGS = ["Tez yetkazdi","Issiq keldi","Chiroyli qadoq","Taom zo'r","Kuryer yaxshi","Narx mos"];
const CATS = [{id:"all",label:"Barchasi",e:"🍽️"},{id:"uzbek",label:"Milliy taomlar",e:"🍲"},{id:"fastfood",label:"Fast Food",e:"🍔"},{id:"pizza",label:"Pitsa",e:"🍕"},{id:"cafe",label:"Kafe",e:"☕"},{id:"sweet",label:"Shirinlik",e:"🍰"},{id:"soup",label:"Suyuq ovqatlar",e:"🥣"},{id:"bbq",label:"Gril & Kabob",e:"🍖"},{id:"drinks",label:"Ichimliklar",e:"🥤"}];
const staffRole = role => ({restaurant_owner:"owner",admin:"admin",courier:"courier"})[role];

const safeDate = value => {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
};

const stageFromStatus = status => {
  const text = String(status || "").toLowerCase();
  if (text.includes("deliver") || text.includes("yetkaz")) return 3;
  if (text.includes("road") || text.includes("yo'l") || text.includes("courier") || text.includes("kuryer")) return 2;
  if (text.includes("prep") || text.includes("tayyor")) return 1;
  return 0;
};

const clampStage = value => {
  const stage = Number(value);
  if (!Number.isFinite(stage)) return 0;
  return Math.min(ORDER_STAGES.length - 1, Math.max(0, stage));
};

const parseOrderItemText = value => {
  const text = String(value || "").trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Oddiy matn formatini pastda ajratamiz.
  }
  return text.split(/[,·]/).map(part => {
    const line = part.trim();
    const match = line.match(/^(\d+)\s*[×x]\s*(.+)$/i) || line.match(/^(.+?)\s*[×x]\s*(\d+)$/i);
    if (!match) return { name: line, qty: 1, price: 0 };
    const firstNumber = /^\d+$/.test(match[1]);
    return {
      name: (firstNumber ? match[2] : match[1]).trim(),
      qty: Number(firstNumber ? match[1] : match[2]) || 1,
      price: 0,
    };
  }).filter(item => item.name);
};

const normalizeOrderItems = order => {
  if (!order || typeof order !== "object") return [];
  const source = order.items ?? order.order_items ?? order.orderItems ?? order.cart_items ?? order.cartItems ?? order.products ?? [];
  const rawItems = typeof source === "string"
    ? parseOrderItemText(source)
    : Array.isArray(source)
      ? source
      : Object.values(source || {});

  return rawItems.map(item => {
    if (typeof item === "string") return parseOrderItemText(item);
    if (!item || typeof item !== "object") return [];
    const linked = item.menu_items || item.menu_item || item.product || item.food || item.dish || {};
    return {
      id: item.id || item.menu_item_id || linked.id,
      name: item.name || item.title || linked.name || linked.title || "Taom",
      qty: Number(item.qty || item.quantity || item.count) || 1,
      price: Number(item.price || item.unit_price || item.amount || linked.price) || 0,
    };
  }).flat().filter(item => item.name);
};

const normalizeOrder = (order = {}) => {
  const safeOrder = order && typeof order === "object" ? order : {};
  return {
    ...safeOrder,
    id: safeOrder.id || safeOrder.local_id || `local-${Date.now()}`,
    resto: safeOrder.restaurants?.name || safeOrder.resto || safeOrder.restaurant_name || "Restoran",
    restoId: safeOrder.restaurant_id || safeOrder.restoId,
    restoE: safeOrder.restaurants?.emoji || safeOrder.restoE || "🍽️",
    restoBg: safeOrder.restaurants?.bg_gradient || safeOrder.restoBg || "linear-gradient(145deg,#F97316,#fbbf24)",
    items: normalizeOrderItems(safeOrder),
    total: Number(safeOrder.total) || 0,
    stage: clampStage(safeOrder.stage ?? stageFromStatus(safeOrder.status)),
    eta: Number(safeOrder.estimated_minutes || safeOrder.eta) || 30,
    status: safeOrder.status || "Qabul qilindi",
    date: safeDate(safeOrder.created_at || safeOrder.date),
    addr: safeOrder.address || safeOrder.addr || "",
    pay: safeOrder.payment_method || safeOrder.pay || "",
    reviewed: Boolean(safeOrder.reviewed),
  };
};

const mergeOrders = (...groups) => {
  const merged = new Map();
  groups.flat().filter(Boolean).map(normalizeOrder).forEach(order => {
    const key = String(order.id);
    const existing = merged.get(key) || {};
    const next = { ...existing, ...order };
    if ((existing.items || []).length > 0 && (order.items || []).length === 0) next.items = existing.items;
    if (existing.total && !order.total) next.total = existing.total;
    if (existing.resto && order.resto === "Restoran") next.resto = existing.resto;
    merged.set(key, next);
  });
  return [...merged.values()].sort((a, b) => safeDate(b.date) - safeDate(a.date));
};

const demoNames = {1:"Shahrisabz Palace",2:"Temur Cafe"};
const demoDish = (r,item) => {
  const id = item.id === 23 ? 1 : item.id;
  if (!r.demo || !(r.id===1 ? id>=1 && id<=14 : id>=15 && id<=22)) return "";
  return "./demo/"+id+".webp";
};
const normalizeRestaurant = r => ({
  ...r,
  demo: demoNames[r.id] === r.name,
  logo: r.logo_url || (demoNames[r.id] === r.name ? "./demo/logo-"+r.id+".svg" : ""),
  cover: r.cover_url || (demoNames[r.id] === r.name ? "./demo/cover-"+r.id+".webp" : ""),
  cats: r.category || r.cats || [],
  fee: Number(r.delivery_fee ?? r.fee) || 0,
  min: Number(r.min_order ?? r.min) || 0,
  bg: r.bg_gradient || r.bg || "linear-gradient(145deg,#F97316,#fbbf24)",
  e: r.emoji || r.e || "🍽️",
  open: r.is_open ?? r.open ?? true,
  reviews: Number(r.review_count ?? r.reviews) || 0,
  rating: Number(r.rating) || 4.5,
  lat: Number(r.lat) || SHAHRISABZ.lat,
  lon: Number(r.lon) || SHAHRISABZ.lon,
  hours: r.work_hours || r.hours || "09:00 - 23:00",
});

const normalizeMenu = menu => ({
  categories: menu?.categories || [],
  items: (menu?.items || []).map(item => ({
    ...item,
    gallery: item.gallery || item.gallery_images || [],
  })),
});

function StaffList({token,type}) {
  const [rows,setRows]=useState(null);
  useEffect(()=>{
    fetch(API+type,{headers:{Authorization:"Bearer "+token}}).then(r=>r.json())
      .then(data=>setRows(Array.isArray(data)?data:false)).catch(()=>setRows(false));
  },[token,type]);
  if (!rows) return <p>{rows===false?"Yuklanmadi":"Yuklanmoqda..."}</p>;
  return rows.length?rows.map(r=><p key={r.id}>{r.code ? r.code+" "+r.discount_percent+"%" : r.name+(r.is_available?" (bo‘sh)":" (band)")}</p>):<p>Ro‘yxat bo‘sh</p>;
}

const mini = window.Telegram?.WebApp?.initData ? window.Telegram.WebApp : null;
if (mini) {
  mini.ready();
  mini.expand();
}

export default function App() {
  const [view, setView] = useState(staffLink && !localStorage.getItem("dx_token") ? "auth" : "main");
  const [isDesktop, setIsDesktop] = useState(typeof window !== "undefined" && window.innerWidth >= 768);
  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 768);
    onResize();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => { window.removeEventListener("resize", onResize); window.removeEventListener("orientationchange", onResize); };
  }, []);
  const [tab, setTab] = useState("home");
  const [resto, setResto] = useState(null);
  const [homeCat, setHomeCat] = useState("all");
  const [homeQ, setHomeQ] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [favs, setFavs] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("dx_favs") || "[]")); } catch { return new Set(); }
  });
  const [cart, setCart] = useState({});
  const [menuCat, setMenuCat] = useState("");
  const [orders,setOrders] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [userLoc, setUserLoc] = useState(SHAHRISABZ);
  const [locLoading, setLocLoading] = useState(false);
  const [addresses, setAddresses] = useState([{id:1,label:"Uyim",addr:"Amir Temur ko'chasi, 45",lat:39.0593,lon:66.8487,active:true},{id:2,label:"Ishim",addr:"Markaziy maydon, 1",lat:39.0610,lon:66.8500,active:false}]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payMethod, setPayMethod] = useState("click");
  const [promoCode, setPromoCode] = useState("");
  const [promoApplied, setPromoApplied] = useState(null);
  const [promoErr, setPromoErr] = useState("");
  const [noCall, setNoCall] = useState(false);
  const [courierNote, setCourierNote] = useState("");
  const [trackingOrder, setTrackingOrder] = useState(null);
  const [reviewOpen, setReviewOpen] = useState(null);
  const [starRest, setStarRest] = useState(0);
  const [starCourier, setStarCourier] = useState(0);
  const [reviewTags, setReviewTags] = useState([]);
  const [reviewText, setReviewText] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState("overview");
  const [panel,setPanel] = useState(null);
  const [offline,setOffline] = useState(false);

  const [restaurants, setRestaurants] = useState([]);
  const [customMenus,setCustomMenus] = useState({});

  const [adminRestaurantId, setAdminRestaurantId] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newItem, setNewItem] = useState({ name: "", description: "", price: "", category: "", image: "", gallery: "" });
  const [editingItemId, setEditingItemId] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.get("/api/restaurants").then(data => {
      if (!Array.isArray(data)) throw Error();
      setRestaurants(data.map(normalizeRestaurant));
    }).catch(()=>setOffline(true)).finally(()=>setLoading(false));
  }, []);

  const [sortBy, setSortBy] = useState("distance");

  // ── Real auth (telefon → kod → token) ──
  const [token, setToken] = useState(() => mini ? null : localStorage.getItem("dx_token"));
  const [miniNotice,setMiniNotice]=useState(mini ? "Telegram orqali kirilmoqda..." : "");
  useEffect(()=>{
    if (!mini) return;
    const controller = new AbortController();
    fetch(API+"/api/auth/telegram",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({initData:mini.initData}),signal:controller.signal
    }).then(async response=>{
      if(response.status===409) return setMiniNotice("Botda /start bosing, telefon raqamingizni ulashing va menyuni qayta oching.");
      if(!response.ok) throw Error();
      const data=await response.json();
      if(!controller.signal.aborted){setToken(data.token);setMiniNotice("");}
    }).catch(()=>{
      if(!controller.signal.aborted) setMiniNotice("Telegram orqali kirilmadi. Menyuni qayta oching yoki Profil orqali kiring.");
    });
    return ()=>controller.abort();
  },[]);
  const [user,setUser] = useState(null);
  const courierName = user?.name;
  const adminRole = staffRole(user?.role);
  const allowed = restaurants.filter(r => panel?.restaurants?.some(x=>x.id===r.id));
  const selectedAdminRestaurant = allowed.find(r=>String(r.id)===adminRestaurantId) || allowed[0];
  const selectedId = selectedAdminRestaurant?.id;
  useEffect(()=>{
    if (!token || !adminRole || !adminOpen) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const path = adminRole==="courier" ? "courier" : "restaurant";
        const response = await fetch(API+"/api/orders/"+path+"/mine",{
          headers:{Authorization:"Bearer "+token}, signal:controller.signal
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) setPanel({...data,token});
      } catch {
        if (!controller.signal.aborted) setPanel({error:true});
      }
    };
    refresh();
    const timer=setInterval(refresh,20000);
    return ()=>{controller.abort();clearInterval(timer)};
  },[adminRole,adminOpen,token]);
  const userName = user?.name || "";
  const userPhone = user?.phone ? "+" + user.phone : "";
  const userBonus = user?.bonus_points || 0;

  const [loginStep, setLoginStep] = useState("phone"); // phone | code
  const [loginPhone, setLoginPhone] = useState("");
  const [loginCode, setLoginCode] = useState("");
  const [loginName, setLoginName] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginErr, setLoginErr] = useState("");

  // ── Menyu (bazadan yuklanadi) ──
  const [menuData, setMenuData] = useState({ categories: [], items: [] });
  const [menuLoading, setMenuLoading] = useState(false);

  const normPhone = p => { const d = String(p || "").replace(/\D/g, ""); return d.startsWith("998") ? d : (d.length === 9 ? "998" + d : d); };

  const [editProfile, setEditProfile] = useState(false);
  const toastIdRef = useRef(0);

  // Foydalanuvchini va manzillarini yuklash
  useEffect(() => {
    if (!token) return;
    const controller=new AbortController();
    fetch(API + "/api/auth/me", { signal:controller.signal, headers: { Authorization: "Bearer " + token } })
      .then(r => r.ok ? r.json() : Promise.reject(r))
      .then(me => {
        setUser(me);
        if (staffRole(me.role) && staffLink) setAdminOpen(true);
        if (me.addresses?.length) {
          setAddresses(me.addresses.map(a => ({ id: a.id, label: a.label || "Manzil", addr: a.address, lat: a.lat, lon: a.lon, active: a.is_active })));
        }
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        if (err.status!==401) return setOffline(true);
        localStorage.removeItem("dx_token");
        localStorage.removeItem("dx_user");
        setToken(null); setUser(null); setOrders([]); setPanel(null);
        if (staffLink) setView("auth");
      });
    return ()=>controller.abort();
  }, [token]);

  // Buyurtmalar tarixini yuklash
  useEffect(() => {
    if (!token) return;
    let active=true;
    const refresh=()=>fetch(API+"/api/orders",{headers:{Authorization:"Bearer "+token}})
      .then(r=>r.json()).then(data=>{
        if(active && Array.isArray(data)) setOrders(prev=>mergeOrders(prev,data));
      }).catch(()=>{ /* Preserve this session's orders while offline. */ });
    if (view!=="main" || adminOpen) return;
    refresh();
    const timer=tab==="orders" ? setInterval(()=>{if(!document.hidden) refresh()},15000) : null;
    return ()=>{active=false;clearInterval(timer)};
  },[token,tab,view,adminOpen]);

  // Buyurtma kuzatuv ekranida — real holatni har 10 soniyada tekshirish
  useEffect(() => {
    if (view !== "tracking" || !trackingOrder || !token) return;
    const tick = () => {
      fetch(API + "/api/orders/" + trackingOrder, { headers: { Authorization: "Bearer " + token } })
        .then(r => r.ok ? r.json() : null)
        .then(fresh => {
          if (!fresh) return;
          setOrders(prev => {
            const next = prev.map(o => String(o.id) === String(trackingOrder)
              ? normalizeOrder({ ...o, ...fresh })
              : o);

            return next;
          });
        }).catch(() => {});
    };
    const iv = setInterval(tick, 10000);
    tick();
    return () => clearInterval(iv);
  }, [view, trackingOrder, token]);

  useEffect(()=>{
    if (!adminOpen || !selectedId || !token) return;
    let active=true;
    fetch(API+"/api/restaurants/"+selectedId+"/menu",{headers:{Authorization:"Bearer "+token}})
      .then(r=>r.json()).then(data=>{
        if(active && data.items) setCustomMenus(prev=>({...prev,[selectedId]:normalizeMenu(data)}));
      }).catch(()=>{ /* Editing requires a successful menu read. */ });
    return ()=>{active=false};
  },[adminOpen,selectedId,token]);

  const activeAddr = addresses.find(a=>a.active) || addresses[0];

  // ── Brauzer "orqaga" tugmasi ilova ichida ishlashi uchun ──
  // Har bir ichki ekran (rest, checkout, tracking, auth) tarixga yoziladi.
  // Orqaga bosilganda saytdan chiqmasdan, oldingi ekranga qaytadi.
  const isInnerView = view !== "main" || checkoutOpen;
  useEffect(() => {
    if (isInnerView) {
      // Ichki ekranga kirdik — tarixga bitta yozuv qo'shamiz
      window.history.pushState({ dxInner: true }, "");
    }
  }, [isInnerView]);

  useEffect(() => {
    const onPop = () => {
      // Orqaga bosildi — agar ichki ekranda bo'lsak, bosh sahifaga qaytamiz
      if (checkoutOpen) { setCheckoutOpen(false); }
      else if (view !== "main") { setView("main"); }
      // Aks holda (bosh sahifada) — brauzer normal ishlaydi (saytdan chiqadi)
    };
    if (mini && mini.isVersionAtLeast("6.1")) {
      const back=mini.BackButton;
      if (view !== "main" || checkoutOpen) back.show(); else back.hide();
      back.onClick(onPop);
      return ()=>back.offClick(onPop);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [view, checkoutOpen]);

  const restWithDist = restaurants.filter(r=>r.has_menu !== false)
    .map(r=>({...r, dist:haversine(userLoc.lat,userLoc.lon,r.lat,r.lon)}));
  const sorted = [...restWithDist].sort((a,b)=> sortBy==="distance" ? a.dist-b.dist : sortBy==="rating" ? b.rating-a.rating : a.fee-b.fee);
  const filteredHome = sorted.filter(r=>{
    const mc = homeCat==="all" || r.cats.includes(homeCat);
    const ms = r.name.toLowerCase().includes(homeQ.toLowerCase());
    return mc && ms;
  });
  const filteredSearch = searchQ.length>0 ? sorted.filter(r=>r.name.toLowerCase().includes(searchQ.toLowerCase()) || r.cats.some(c=>CATS.find(ct=>ct.id===c)?.label.toLowerCase().includes(searchQ.toLowerCase()))) : sorted;

  const cartCount = Object.values(cart).reduce((s,v)=>s+v,0);
  const cartSubtotal = Object.entries(cart).reduce((s,[id,qty])=>{const item=menuData.items.find(m=>m.id===+id);return s+(item?.price||0)*qty;},0);
  const promoDisc = promoApplied ? Math.round(cartSubtotal*(promoApplied.discount/100)) : 0;
  const cartTotal = cartSubtotal - promoDisc + (resto?.fee||0);

  const addToast = (msg, type="ok") => {
    const id = ++toastIdRef.current;
    setToasts(p=>[...p,{id,msg,type}]);
    setTimeout(()=>setToasts(p=>p.filter(t=>t.id!==id)),2500);
  };

  const getLocation = () => {
    setLocLoading(true);
    if(navigator.geolocation){
      navigator.geolocation.getCurrentPosition(pos=>{
        setUserLoc({lat:pos.coords.latitude,lon:pos.coords.longitude});
        setLocLoading(false);
        addToast("Manzilingiz aniqlandi ✓");
      },()=>{setLocLoading(false);addToast("GPS ruxsat berilmadi","err");});
    } else {
      setLocLoading(false);addToast("GPS mavjud emas","err");
    }
  };

  const openResto = async (r) => {
    setResto(r); setView("rest"); setCart({});
    setPromoApplied(null); setPromoErr("");
    setMenuData({ categories: [], items: [] });
    setMenuCat("");
    setMenuLoading(true);
    try {
      const data=await api.get("/api/restaurants/"+r.id+"/menu");
      if (!Array.isArray(data.items)) throw Error();
      const menu=normalizeMenu(data);
      setMenuData(menu);
      setMenuCat(menu.categories[0]?.name || "");
    } catch {
      addToast("Menyu yuklanmadi","err");
    }
    setMenuLoading(false);
  };
  const goBack = () => { if(checkoutOpen){setCheckoutOpen(false);return;} setView("main"); };
  const changeTab = t => { setTab(t); setView("main"); };
  const toggleFav = (id,e) => {e&&e.stopPropagation();setFavs(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);localStorage.setItem("dx_favs",JSON.stringify([...n]));return n;});};
  const addItem = id => {setCart(p=>({...p,[id]:(p[id]||0)+1}));const it=menuData.items.find(m=>m.id===id);addToast((it?.name||"Taom")+" qo'shildi ✓");};
  const removeItem = id => setCart(p=>{const n={...p};n[id]>1?n[id]--:delete n[id];return n;});

  const applyPromo = () => {
    const code = promoCode.trim().toUpperCase();
    api.post("/api/promo/validate", {code}).then(data => {
      if(data.valid && data.discount>0 && data.discount<=100){setPromoApplied({code,discount:Number(data.discount)});setPromoErr("");addToast(data.description+" 🎉");}
      else{setPromoErr(data.error||"Noto'g'ri kod");setPromoApplied(null);}
    }).catch(()=>{setPromoErr("Xatolik");});
  };

  const estDelivery = r => {
    const d = r ? haversine(userLoc.lat,userLoc.lon,r.lat,r.lon) : 1;
    return Math.round(10 + d*8);
  };

  const placeOrder = (authToken = token) => {
    if (typeof authToken !== "string") authToken = token;
    if(!authToken){addToast("Avval tizimga kiring","err");setView("auth");return;}
    if(cartSubtotal < (resto?.min||0)){addToast("Minimal buyurtma: "+fmt(resto.min),"err");return;}
    const items = Object.entries(cart).map(([id,qty])=>{
      const it = menuData.items.find(m=>m.id===+id);
      return {id:+id, name:it?.name, price:it?.price, qty};
    });
    const orderPayload = {
      restaurant_id: resto.id,
      items,
      subtotal:cartSubtotal, discount:promoDisc,
      delivery_fee:resto.fee||resto.delivery_fee,
      total:cartTotal,
      address:activeAddr.addr,
      lat:activeAddr.lat, lon:activeAddr.lon,
      payment_method:payMethod,
      promo_code:promoApplied?.code,
      no_call:noCall, courier_note:courierNote,
      estimated_minutes:estDelivery(resto)
    };
    api.post("/api/orders", orderPayload, authToken).then(apiOrd => {
      if (apiOrd?.error) { addToast(apiOrd.error, "err"); return; }
      const ord = normalizeOrder({
        id: apiOrd.id || `local-${Date.now()}`, resto:resto.name, restoId:resto.id, restoE:resto.e, restoBg:resto.bg,
        items, subtotal:cartSubtotal, discount:promoDisc, fee:resto.fee, total:cartTotal,
        date:new Date(), status:"Qabul qilindi", stage:0, eta:estDelivery(resto),
        addr:activeAddr.addr, pay:payMethod, noCall, courierNote,
        reviewed:false, stageTime:Date.now()
      });
      setOrders(prev => {
        const next = mergeOrders([ord], prev);

        return next;
      });
      setCart({}); setPromoApplied(null); setPromoCode(""); setCheckoutOpen(false);
      addToast("Buyurtma qabul qilindi! 🎉");
      setTrackingOrder(ord.id);
      setView("tracking");
    }).catch(()=>{
      addToast("Buyurtma yuborilmadi", "err");
    });
  };

  const [reviewSaving,setReviewSaving]=useState(false);
  const submitReview = async () => {
    if(!reviewOpen || reviewSaving || !starRest) return;
    setReviewSaving(true);
    const saved=await api.post("/api/orders/"+reviewOpen.id+"/review",{
      restaurant_rating:starRest,courier_rating:starCourier||null,tags:reviewTags,comment:reviewText
    },token).catch(()=>null);
    setReviewSaving(false);
    if (!saved?.id) return addToast(saved?.error==="Avval baholangan"?saved.error:"Sharh saqlanmadi. Qayta urinib ko‘ring","err");
    setOrders(prev => {
      const next = prev.map(o => String(o.id) === String(reviewOpen.id) ? { ...o, reviewed:true, rating:starRest, courierRating:starCourier, reviewTags, reviewText } : o);

      return next;
    });
    setRestaurants(prev=>prev.map(r=>{
      if(r.id===reviewOpen.restoId){
        const newR = +((r.rating*r.reviews+starRest)/(r.reviews+1)).toFixed(1);
        return {...r,rating:newR,reviews:r.reviews+1};
      }
      return r;
    }));
    addToast("Sharhingiz qabul qilindi! Rahmat ⭐");
    setReviewOpen(null); setStarRest(0); setStarCourier(0); setReviewTags([]); setReviewText("");
  };

  const updateOrder = async (id,stage) => {
    const saved=await api.patch("/api/orders/"+id+"/stage",{stage},token).catch(()=>null);
    if(saved?.stage!==stage) return addToast("Holat saqlanmadi","err");
    setPanel(prev=>prev?.orders ? {...prev,orders:prev.orders.map(o=>o.id===id?{...o,...saved}:o)} : prev);
    addToast(stage!==2 ? saved.status : saved.notified
      ? saved.notified+" ta kuryerga xabar yuborildi. Javob kutilmoqda."
      : "Kuryerga xabar bormadi. Buyurtma navbatda.");
  };
  const selectedAdminMenu=customMenus[selectedId] || {categories:[],items:[]};

  const saveCustomMenu = (restaurantId, menu) => {
    setCustomMenus(prev => {
      const next = { ...prev, [String(restaurantId)]: menu };

      return next;
    });
    if (resto && String(resto.id) === String(restaurantId)) {
      setMenuData(menu);
      if (menu.categories.length && !menu.categories.some(c => c.name === menuCat)) setMenuCat(menu.categories[0].name);
    }
  };

  const addAdminCategory = async () => {
    if (!selectedAdminRestaurant || !newCategory.trim()) return;
    const current = selectedAdminMenu;
    const exists = current.categories.some(c => c.name.toLowerCase() === newCategory.trim().toLowerCase());
    if (exists) { addToast("Bu bo'lim bor", "err"); return; }
    const category=await api.post("/api/restaurants/"+selectedId+"/categories",{name:newCategory.trim()},token).catch(()=>null);
    if (!category?.id) return addToast("Bo‘lim saqlanmadi","err");
    saveCustomMenu(selectedId,{...current,categories:[...current.categories,category]});

    setNewCategory("");
    setNewItem(prev => ({ ...prev, category: category.name }));
    addToast("Bo'lim qo'shildi ✓");
  };

  const addAdminItem = async () => {
    if (!selectedAdminRestaurant || !newItem.name.trim()) return;
    const current = selectedAdminMenu;
    const category = current.categories.find(c => c.name === newItem.category) || current.categories[0];
    if (!category) { addToast("Avval bo'lim qo'shing", "err"); return; }
    const price = Number(newItem.price);
    if (!Number.isSafeInteger(price) || price <= 0) return addToast("Narxni tekshiring","err");
    const image=newItem.image.trim();
    const payload={
      name:newItem.name.trim(),description:newItem.description.trim(),category_id:category.id,price,
      image_url:image.startsWith("data:")?undefined:image||null,
      image_base64:image.startsWith("data:")?image:undefined,
      gallery_images:newItem.gallery.split("\n").map(x=>x.trim()).filter(Boolean)
    };
    const item=await (editingItemId
      ? api.patch("/api/restaurants/menu/items/"+editingItemId,payload,token)
      : api.post("/api/restaurants/"+selectedId+"/menu/items",payload,token)).catch(()=>null);
    if(!item?.id) return addToast("Taom saqlanmadi","err");

    const items = editingItemId
      ? current.items.map(existing => String(existing.id) === String(editingItemId) ? { ...existing, ...item, id: existing.id } : existing)
      : [item, ...current.items];
    saveCustomMenu(selectedAdminRestaurant.id, { ...current, items });
    setNewItem({ name: "", description: "", price: "", category: category.name, image: "", gallery: "" });
    setEditingItemId(null);
    addToast(editingItemId ? "Taom yangilandi ✓" : "Taom menyuga qo'shildi ✓");
  };

  const editAdminItem = item => {
    const category = selectedAdminMenu.categories.find(c => c.id === item.category_id);
    setEditingItemId(item.id);
    setNewItem({
      name: item.name || "",
      description: item.description || "",
      price: String(item.price || ""),
      category: category?.name || selectedAdminMenu.categories[0]?.name || "",
      image: item.image_url || "",
      gallery: (item.gallery || []).join("\n"),
    });
    addToast("Taom tahrirlashga ochildi");
  };

  const deleteAdminItem = async itemId => {
    if (!selectedAdminRestaurant) return;
    const current = selectedAdminMenu;
    const saved=await api.del("/api/restaurants/menu/items/"+itemId,token).catch(()=>null);
    if(!saved?.ok) return addToast("Taom o‘chirilmadi","err");

    saveCustomMenu(selectedAdminRestaurant.id, { ...current, items: current.items.filter(item => String(item.id) !== String(itemId)) });
    if (String(editingItemId) === String(itemId)) {
      setEditingItemId(null);
      setNewItem({ name: "", description: "", price: "", category: "", image: "", gallery: "" });
    }
    addToast("Taom o'chirildi");
  };

  const updateRestaurantMeta=async (id,patch)=>{
    const saved=await api.patch("/api/restaurants/"+id,patch,token).catch(()=>null);
    if(!saved?.id || Object.keys(patch).some(key=>saved[key]!==patch[key])) return addToast("Saqlanmadi","err");
    setRestaurants(prev=>prev.map(r=>r.id===id?normalizeRestaurant(saved):r));
    addToast("Saqlandi");
  };

  const restaurantForOrder = order => restaurants.find(r => String(r.id) === String(order.restoId) || r.name === order.resto) || null;

  const readImageFiles = files => Promise.all([...files].map(file => new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  }))).then(urls => urls.filter(Boolean));

  const menuItems = menuCat ? menuData.items.filter(m => menuData.categories.find(c => c.id === m.category_id)?.name === menuCat) : menuData.items;

  const CSS = `
    @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&display=swap');
    *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;margin:0;padding:0;}
    html,body,#root{font-family:'Nunito','Segoe UI',sans-serif;background:#f0e6d8;margin:0;padding:0;width:100%;overflow-x:hidden;}
    body{display:flex;justify-content:center;}
    #root{width:100%;max-width:480px;}
    ::-webkit-scrollbar{display:none;}
    img,svg{max-width:100%;}
    .hs{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;}
    .hs::-webkit-scrollbar{display:none;}
    .cd{transition:transform .15s;cursor:pointer;}
    .cd:active{transform:scale(.97);}
    .ob{background:${P};color:white;border:none;border-radius:14px;cursor:pointer;font-family:inherit;font-weight:800;transition:opacity .15s;}
    .ob:active{opacity:.8;}
    .ob:disabled{opacity:.5;cursor:not-allowed;}
    .hb{background:white;border:none;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15);}
    .row{display:flex;align-items:center;}
    .pr{display:flex;align-items:center;justify-content:space-between;padding:14px 0;border-bottom:1px solid #f5e6d8;cursor:pointer;}
    .pr:active{opacity:.7;}
    input[type=text],input[type=tel],input[type=number],textarea{border:1.5px solid #e5d5c5;border-radius:12px;padding:10px 14px;font-family:inherit;font-size:16px;outline:none;width:100%;background:white;}
    input:focus,textarea:focus{border-color:${P};}
    textarea{resize:none;}
    .fixed-bar{position:fixed;bottom:0;left:0;right:0;margin:0 auto;width:100%;max-width:480px;z-index:100;}
  `;

  const W = {background:"#FFF7ED",minHeight:"100vh",width:"100%",maxWidth:isDesktop?"100%":480,margin:"0 auto",position:"relative",overflowX:"hidden"};
  // Ichki sahifalar (resto, checkout, tracking, auth) desktopda markazda 600px
  const WP = {background:"#FFF7ED",minHeight:"100vh",width:"100%",maxWidth:isDesktop?600:480,margin:"0 auto",position:"relative",overflowX:"hidden"};
  const SH = {background:"white",padding:"14px 16px",position:"sticky",top:0,zIndex:100,boxShadow:"0 1px 12px rgba(0,0,0,.06)"};
  const BN = {position:"fixed",bottom:0,left:0,right:0,margin:"0 auto",width:"100%",maxWidth:isDesktop?760:480,background:"white",borderTop:"1px solid #f0f0f0",padding:"10px 0 16px",display:"flex",zIndex:100,boxShadow:"0 -4px 20px rgba(0,0,0,.08)",borderRadius:isDesktop?"20px 20px 0 0":0};

  const RestoCard = ({r}) => (
    <div className="cd" onClick={()=>openResto(r)} style={{background:"white",borderRadius:20,overflow:"hidden",boxShadow:"0 4px 16px rgba(0,0,0,.08)"}}>
      <div style={{background:r.cover?`center/cover url("${r.cover}")`:r.bg,height:isDesktop?170:120,position:"relative",display:"flex",alignItems:"center",justifyContent:"center"}}>
        {r.logo?<img src={r.logo} alt="" width="44" height="44" style={{position:"absolute",left:10,bottom:8,border:"2px solid white",borderRadius:"50%"}}/>:<span style={{fontSize:isDesktop?64:42}}>{r.e}</span>}
        {!r.open&&<div style={{position:"absolute",inset:0,background:"rgba(0,0,0,.45)",display:"flex",alignItems:"center",justifyContent:"center"}}><span style={{color:"white",fontWeight:800,fontSize:12,background:"rgba(0,0,0,.4)",padding:"4px 12px",borderRadius:20}}>Yopiq</span></div>}
        {r.badge&&<div style={{position:"absolute",top:8,left:8,background:"rgba(0,0,0,.65)",borderRadius:20,padding:"3px 10px",fontSize:11,fontWeight:700,color:"white"}}>{r.badge}</div>}
        <button className="hb" style={{position:"absolute",top:8,right:8}} onClick={e=>toggleFav(r.id,e)}>
          <Heart size={14} fill={favs.has(r.id)?"#ef4444":"none"} color={favs.has(r.id)?"#ef4444":"#aaa"} strokeWidth={2}/>
        </button>
      </div>
      <div style={{padding:isDesktop?"14px 14px 16px":"10px 10px 12px"}}>
        <div style={{fontWeight:800,fontSize:isDesktop?16:13,color:"#1a1a1a",marginBottom:4,lineHeight:1.2}}>{r.name}</div>
        <div style={{display:"flex",alignItems:"center",gap:3,marginBottom:5}}>
          <Star size={isDesktop?13:11} fill="#fbbf24" color="#fbbf24"/>
          <span style={{fontSize:isDesktop?13:12,fontWeight:700,color:"#1a1a1a"}}>{r.rating}</span>
          <span style={{fontSize:isDesktop?12:11,color:"#bbb"}}>({r.reviews})</span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:6}}>
          <Clock size={isDesktop?12:11} color="#aaa"/>
          <span style={{fontSize:isDesktop?12:11,color:"#888",fontWeight:600}}>{estDelivery(r)} min</span>
          <span style={{width:3,height:3,background:"#eee",borderRadius:"50%"}}/>
          <MapPin size={isDesktop?11:10} color="#aaa"/>
          <span style={{fontSize:isDesktop?12:11,color:"#888",fontWeight:600}}>{r.dist} km</span>
        </div>
      </div>
    </div>
  );

  const bottomNav = (
    <div style={BN}>
      {[{id:"home",icon:Home,label:"Bosh sahifa"},{id:"search",icon:Search,label:"Qidiruv"},{id:"orders",icon:ShoppingBag,label:"Buyurtmalar"},{id:"profile",icon:User,label:"Profil"}].map(({id,icon:Icon,label})=>(
        <button key={id} onClick={()=>changeTab(id)} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3,background:"none",border:"none",cursor:"pointer",position:"relative"}}>
          <Icon size={22} color={tab===id?P:"#ccc"} strokeWidth={tab===id?2.5:1.8}/>
          {id==="orders"&&orders.filter(o=>o.stage<3).length>0&&<span style={{position:"absolute",top:0,right:"calc(50% - 18px)",background:"#ef4444",color:"white",fontSize:9,fontWeight:800,width:16,height:16,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center"}}>{orders.filter(o=>o.stage<3).length}</span>}
          <span style={{fontSize:10,fontWeight:700,color:tab===id?P:"#ccc"}}>{label}</span>
          {tab===id&&<span style={{width:4,height:4,background:P,borderRadius:"50%"}}/>}
        </button>
      ))}
    </div>
  );

  const sendCode = () => {
    const phone = normPhone(loginPhone);
    if(phone.length < 12){ setLoginErr("Raqam noto'g'ri"); return; }
    setLoginLoading(true); setLoginErr("");
    api.post("/api/auth/send-code", { phone }).then(r => {
      if(r.error){
        if(r.need_telegram) setLoginErr("Avval Telegram botda raqamingizni ulashing");
        else setLoginErr(r.error);
        return;
      }
      setLoginStep("code");
      addToast(r.channel==="telegram" ? "Kod Telegramga yuborildi ✓" : "Kod yuborildi ✓");
    }).catch(()=>setLoginErr("Tarmoq xatosi")).finally(()=>setLoginLoading(false));
  };

  const verifyCode = () => {
    const phone = normPhone(loginPhone);
    setLoginLoading(true); setLoginErr("");
    api.post("/api/auth/verify-code", { phone, code: loginCode, name: loginName||undefined }).then(r => {
      if(r.error || !r.token){ setLoginErr(r.error||"Kod noto'g'ri"); return; }
      if (!mini) {
        localStorage.setItem("dx_token", r.token);
        localStorage.setItem("dx_user", JSON.stringify(r.user));
      }
      setToken(r.token); setUser(r.user);
      setLoginStep("phone"); setLoginCode(""); setLoginPhone(""); setLoginName(""); setLoginErr("");
      addToast(`Xush kelibsiz, ${r.user?.name||""}! 👋`);
      if (checkoutOpen && resto && cartCount > 0) {
        placeOrder(r.token);
      } else {
        setView("main");
      }
    }).catch(()=>setLoginErr("Tarmoq xatosi")).finally(()=>setLoginLoading(false));
  };

  if(view==="auth") return (
    <div style={{...WP,padding:"40px 24px"}}>
      <style>{CSS}</style>
      <div style={{textAlign:"center",marginBottom:32}}>
        <img src="./logo.svg" alt="Dasturxon" width="150" height="119"/>
        <div style={{fontSize:13,color:"#aaa",marginTop:6}}>{loginStep==="phone" ? "Raqamingizni kiriting" : "Tasdiqlash kodi"}</div>
      </div>

      {loginStep==="phone" ? (<>
        <div style={{marginBottom:14}}>
          <label style={{fontSize:13,fontWeight:700,color:"#555",display:"block",marginBottom:6}}>Telefon raqam</label>
          <input type="tel" value={loginPhone} onChange={e=>setLoginPhone(e.target.value)} placeholder="+998 90 000 00 00" autoFocus/>
        </div>
        <div style={{marginBottom:14}}>
          <label style={{fontSize:13,fontWeight:700,color:"#555",display:"block",marginBottom:6}}>Ismingiz <span style={{color:"#aaa",fontWeight:500}}>(yangi bo'lsangiz)</span></label>
          <input type="text" value={loginName} onChange={e=>setLoginName(e.target.value)} placeholder="Abu Bakr"/>
        </div>
        <button className="ob" onClick={sendCode} disabled={loginLoading} style={{width:"100%",padding:"15px",fontSize:15,borderRadius:16,marginTop:8,opacity:loginLoading?0.6:1}}>
          {loginLoading ? "Yuborilmoqda…" : "Kod yuborish →"}
        </button>
        <div style={{fontSize:12,color:"#aaa",textAlign:"center",marginTop:14,lineHeight:1.5}}>
          Kod Telegram orqali keladi.<br/>
          Hali botda ro'yxatdan o'tmaganmisiz? <a href="https://t.me/dasturxon_app_bot" target="_blank" rel="noreferrer" style={{color:P,fontWeight:800,textDecoration:"none"}}>@dasturxon_app_bot</a>
        </div>
      </>) : (<>
        <div style={{marginBottom:14,fontSize:13,color:"#555",textAlign:"center"}}>
          <b>+{normPhone(loginPhone)}</b> raqamiga Telegramda 6 xonali kod yuborildi
        </div>
        <input type="text" inputMode="numeric" value={loginCode} onChange={e=>setLoginCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="123456" autoFocus
          style={{width:"100%",padding:"18px 14px",fontSize:24,textAlign:"center",letterSpacing:6,fontWeight:800,borderRadius:16,border:"1px solid #eadcc8",background:"#fffaf3",marginBottom:14}}/>
        <button className="ob" onClick={verifyCode} disabled={loginLoading||loginCode.length!==6} style={{width:"100%",padding:"15px",fontSize:15,borderRadius:16,opacity:(loginLoading||loginCode.length!==6)?0.6:1}}>
          {loginLoading ? "Tekshirilmoqda…" : "Kirish →"}
        </button>
        <button onClick={()=>{setLoginStep("phone");setLoginCode("");setLoginErr("");}} style={{width:"100%",marginTop:8,padding:"10px",borderRadius:16,border:"none",background:"transparent",fontSize:13,color:"#888",cursor:"pointer",fontFamily:"inherit"}}>
          ← Raqamni o'zgartirish
        </button>
      </>)}

      {loginErr && <div style={{marginTop:14,fontSize:13,color:"#ef4444",textAlign:"center",fontWeight:700}}>{loginErr}</div>}

      <button onClick={()=>setView("main")} style={{width:"100%",marginTop:14,padding:"12px",borderRadius:16,border:"none",background:"transparent",fontSize:14,color:"#aaa",cursor:"pointer",fontFamily:"inherit"}}>
        Keyinroq
      </button>
    </div>
  );

  if(view==="tracking") {
    const ord = orders.find(o=>String(o.id)===String(trackingOrder));
    if(!ord) return (
      <div style={WP}>
        <style>{CSS}</style>
        <div style={SH}>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <button onClick={()=>setView("main")} style={{background:"#FFF0E5",border:"none",borderRadius:12,width:38,height:38,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><ArrowLeft size={20} color="#1a1a1a"/></button>
            <span style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>Buyurtma kuzatuv</span>
          </div>
        </div>
        <div style={{padding:"60px 24px",textAlign:"center"}}>
          <div style={{fontSize:64,marginBottom:16}}>📦</div>
          <div style={{fontWeight:900,fontSize:20,color:"#1a1a1a",marginBottom:8}}>Buyurtma topilmadi</div>
          <div style={{fontSize:14,color:"#888",lineHeight:1.5,marginBottom:24}}>Ro'yxat yangilangan bo'lishi mumkin. Buyurtmalar sahifasidan qayta ochib ko'ring.</div>
          <button className="ob" onClick={()=>{setView("main");setTab("orders");}} style={{padding:"14px 24px",fontSize:15}}>Buyurtmalarimga qaytish</button>
        </div>
      </div>
    );
    const step=trackingStep(ord);
    const pct = Math.round(((step+1)/trackingSteps.length)*100);
    const ordItems = normalizeOrderItems(ord);
    return (
      <div style={WP}>
        <style>{CSS}</style>
        <div style={SH}>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <button onClick={()=>setView("main")} style={{background:"#FFF0E5",border:"none",borderRadius:12,width:38,height:38,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><ArrowLeft size={20} color="#1a1a1a"/></button>
            <span style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>Buyurtma kuzatuv</span>
          </div>
        </div>
        <div style={{padding:"20px 16px 100px"}}>
          <div style={{background:ord.restoBg,borderRadius:20,padding:"20px",marginBottom:20,textAlign:"center"}}>
            <div style={{fontSize:48,marginBottom:8}}>{STAGE_ICONS[ord.stage]}</div>
            <div style={{color:"white",fontWeight:900,fontSize:18,marginBottom:4}}>{orderStatusText(ord)}</div>
            {ord.stage===2&&ord.delivery_code&&<div style={{background:"white",borderRadius:8,padding:12,marginTop:14}}>
              <strong style={{color:"#212121",fontSize:19}}>Yetkazish kodi: {ord.delivery_code}</strong>
              <div style={{color:"#555",fontSize:13,marginTop:4}}>Kodni faqat taomni olganingizdan keyin kuryerga ayting.</div>
            </div>}
          </div>
          <div style={{background:"white",borderRadius:20,padding:"20px",marginBottom:16,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
            <div style={{marginBottom:16}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:8}}>
                <span style={{fontSize:13,color:"#888"}}>Holat</span>
                <span style={{fontSize:13,fontWeight:800,color:P}}>{step+1} / {trackingSteps.length}</span>
              </div>
              <div style={{background:"#f5e6d8",borderRadius:20,height:8,overflow:"hidden"}}>
                <div style={{background:P,width:pct+"%",height:"100%",borderRadius:20,transition:"width 1s ease"}}/>
              </div>
            </div>
            {trackingSteps.map((s,i)=>(
              <div key={s} style={{display:"flex",alignItems:"center",gap:12,marginBottom:12}}>
                <CheckCircle size={20} color={i<step||step===5?"#16934c":i===step?P:"#ddd"}/>
                <span style={{fontWeight:i===step?900:600,fontSize:14,color:i>step?"#888":"#1a1a1a"}}>{s}</span>
              </div>
            ))}
          </div>
          <div style={{background:"white",borderRadius:20,padding:"16px",marginBottom:16,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
            <div style={{fontWeight:800,fontSize:15,marginBottom:12,color:"#1a1a1a"}}>📋 Buyurtma tafsiloti</div>
            {ordItems.length === 0 && (
              <div style={{fontSize:13,color:"#888",lineHeight:1.5}}>Taomlar ro'yxati serverdan to'liq kelmadi, lekin buyurtma qabul qilingan. Yangi buyurtmalarda mahsulotlar shu yerda ko'rinadi.</div>
            )}
            {ordItems.map((it,i)=>(
              <div key={i} style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
                <span style={{fontSize:13,color:"#555"}}>{it.name} × {it.qty}</span>
                <span style={{fontSize:13,fontWeight:700,color:"#1a1a1a"}}>{fmt(it.price*it.qty)}</span>
              </div>
            ))}
            <div style={{borderTop:"1px solid #f5e6d8",marginTop:10,paddingTop:10}}>
              {ord.discount>0&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:13,color:"#22c55e"}}>Chegirma</span><span style={{fontSize:13,color:"#22c55e"}}>-{fmt(ord.discount)}</span></div>}
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:13,color:"#888"}}>Yetkazma</span><span style={{fontSize:13,color:"#888"}}>{fmt(ord.fee)}</span></div>
              <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontWeight:800,fontSize:14}}>Jami</span><span style={{fontWeight:900,fontSize:16,color:P}}>{fmt(ord.total)}</span></div>
            </div>
          </div>
          {ord.stage===3&&!ord.reviewed&&(
            <button className="ob" onClick={()=>{setView("main");setTab("orders");setReviewOpen(ord);setStarRest(0);setStarCourier(0);setReviewTags([]);setReviewText("");}} style={{width:"100%",padding:"15px",fontSize:15,borderRadius:16}}>
              ⭐ Buyurtmani baholang
            </button>
          )}
          {ord.stage===3&&ord.reviewed&&(
            <div style={{textAlign:"center",padding:"16px",background:"#dcfce7",borderRadius:16,color:"#16a34a",fontWeight:700}}>
              ✓ Sharhingiz qabul qilindi. Rahmat!
            </div>
          )}
        </div>
      </div>
    );
  }

  if(view==="rest" && resto) {
    const r = restWithDist.find(x=>x.id===resto.id)||resto;
    return (
      <div style={WP}>
        <style>{CSS}</style>
        {checkoutOpen ? (
          <div style={{padding:"0 0 100px"}}>
            <div style={SH}>
              <div style={{display:"flex",alignItems:"center",gap:12}}>
                <button onClick={()=>setCheckoutOpen(false)} style={{background:"#FFF0E5",border:"none",borderRadius:12,width:38,height:38,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><ArrowLeft size={20} color="#1a1a1a"/></button>
                <span style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>Buyurtmani rasmiylashtirish</span>
              </div>
            </div>
            <div style={{padding:"16px"}}>
              <div style={{background:"white",borderRadius:20,padding:"16px",marginBottom:14,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
                <div style={{fontWeight:800,fontSize:15,marginBottom:12,color:"#1a1a1a"}}>📍 Yetkazish manzili</div>
                {addresses.map(a=>(
                  <div key={a.id} onClick={()=>setAddresses(prev=>prev.map(x=>({...x,active:x.id===a.id})))} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 0",borderBottom:"1px solid #f5e6d8",cursor:"pointer"}}>
                    <div style={{width:36,height:36,borderRadius:10,background:a.active?"#FFF0E5":"#f5f5f5",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                      <MapPin size={16} color={a.active?P:"#aaa"}/>
                    </div>
                    <div style={{flex:1}}>
                      <div style={{fontWeight:700,fontSize:13,color:"#1a1a1a"}}>{a.label}</div>
                      <div style={{fontSize:12,color:"#aaa"}}>{a.addr}</div>
                    </div>
                    {a.active&&<CheckCircle size={18} color={P}/>}
                  </div>
                ))}
                <button onClick={getLocation} style={{display:"flex",alignItems:"center",gap:8,marginTop:10,background:"none",border:"none",cursor:"pointer",color:P,fontFamily:"inherit",fontWeight:700,fontSize:13}}>
                  <Navigation size={14}/> {locLoading?"Aniqlanmoqda...":"GPS bilan manzil aniqlash"}
                </button>
              </div>
              <div style={{background:"white",borderRadius:20,padding:"16px",marginBottom:14,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
                <div style={{fontWeight:800,fontSize:15,marginBottom:12,color:"#1a1a1a"}}>💳 To'lov usuli</div>
                {[{id:"click",label:"Click",e:"💳"},{id:"payme",label:"Payme",e:"📱"},{id:"cash",label:"Naqd pul",e:"💵"}].map(m=>(
                  <div key={m.id} onClick={()=>setPayMethod(m.id)} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 0",borderBottom:"1px solid #f5e6d8",cursor:"pointer"}}>
                    <span style={{fontSize:20}}>{m.e}</span>
                    <span style={{flex:1,fontWeight:700,fontSize:13,color:"#1a1a1a"}}>{m.label}</span>
                    {payMethod===m.id&&<CheckCircle size={18} color={P}/>}
                  </div>
                ))}
              </div>
              <div style={{background:"white",borderRadius:20,padding:"16px",marginBottom:14,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
                <div style={{fontWeight:800,fontSize:15,marginBottom:12,color:"#1a1a1a"}}>🎁 Promo kod</div>
                <div style={{display:"flex",gap:8}}>
                  <input type="text" value={promoCode} onChange={e=>setPromoCode(e.target.value.toUpperCase())} placeholder="DASTURXON10" style={{flex:1}}/>
                  <button className="ob" onClick={applyPromo} style={{padding:"10px 14px",borderRadius:12,fontSize:13}}>Qo'llanish</button>
                </div>
                {promoErr&&<div style={{fontSize:12,color:"#ef4444",marginTop:6}}>{promoErr}</div>}
                {promoApplied&&<div style={{fontSize:12,color:"#22c55e",marginTop:6}}>✓ {promoApplied.discount}% chegirma</div>}

              </div>
              <div style={{background:"white",borderRadius:20,padding:"16px",marginBottom:14,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
                <div style={{fontWeight:800,fontSize:15,marginBottom:12,color:"#1a1a1a"}}>📝 Kuryer uchun izoh</div>
                <textarea value={courierNote} onChange={e=>setCourierNote(e.target.value)} placeholder="Qavat, eshik kodi, qo'ng'iroq qiling..." rows={2} style={{width:"100%"}}/>
                <div style={{display:"flex",alignItems:"center",gap:8,marginTop:10,cursor:"pointer"}} onClick={()=>setNoCall(!noCall)}>
                  <div style={{width:20,height:20,borderRadius:6,border:`2px solid ${noCall?P:"#ddd"}`,background:noCall?"#FFF0E5":"white",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                    {noCall&&<CheckCircle size={12} color={P}/>}
                  </div>
                  <span style={{fontSize:13,color:"#555"}}>Qo'ng'iroq qilmaslik (faqat SMS)</span>
                </div>
              </div>
              <div style={{background:"white",borderRadius:20,padding:"16px",marginBottom:80,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
                <div style={{fontWeight:800,fontSize:15,marginBottom:10,color:"#1a1a1a"}}>🧾 Hisob</div>
                {Object.entries(cart).map(([id,qty])=>{const it=menuData.items.find(m=>m.id===+id);return it?(<div key={id} style={{display:"flex",justifyContent:"space-between",marginBottom:6}}><span style={{fontSize:13,color:"#555"}}>{it.name} × {qty}</span><span style={{fontSize:13,fontWeight:700}}>{fmt(it.price*qty)}</span></div>):null;})}
                <div style={{borderTop:"1px solid #f5e6d8",marginTop:10,paddingTop:10}}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:13,color:"#888"}}>Mahsulotlar</span><span style={{fontSize:13}}>{fmt(cartSubtotal)}</span></div>
                  {promoDisc>0&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:13,color:"#22c55e"}}>Chegirma</span><span style={{fontSize:13,color:"#22c55e"}}>-{fmt(promoDisc)}</span></div>}
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:13,color:"#888"}}>Yetkazma</span><span style={{fontSize:13}}>{fmt(r.fee)}</span></div>
                  <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontWeight:800,fontSize:15}}>Jami</span><span style={{fontWeight:900,fontSize:18,color:P}}>{fmt(cartTotal)}</span></div>
                </div>
              </div>
            </div>
            <div style={{position:"fixed",bottom:0,left:0,right:0,margin:"0 auto",width:"100%",maxWidth:isDesktop?600:480,padding:"12px 16px 24px",zIndex:100}}>
              <button className="ob" onClick={()=>placeOrder()} style={{width:"100%",padding:"15px 20px",fontSize:15,borderRadius:18,boxShadow:"0 8px 30px rgba(249,115,22,.4)"}}>
                Buyurtma berish — {fmt(cartTotal)}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{background:r.cover?`center/cover url("${r.cover}")`:r.bg,height:200,position:"relative",display:"flex",alignItems:"flex-end",justifyContent:"center",paddingBottom:20}}>
              <button onClick={goBack} style={{position:"absolute",top:16,left:16,background:"rgba(255,255,255,.9)",border:"none",borderRadius:12,width:40,height:40,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><ArrowLeft size={20} color="#1a1a1a"/></button>
              <button onClick={e=>toggleFav(r.id,e)} style={{position:"absolute",top:16,right:16,background:"rgba(255,255,255,.9)",border:"none",borderRadius:12,width:40,height:40,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><Heart size={18} fill={favs.has(r.id)?"#ef4444":"none"} color={favs.has(r.id)?"#ef4444":"#555"}/></button>
              {r.logo?<img src={r.logo} alt="" width="68" height="68" style={{position:"absolute",left:16,bottom:12,border:"3px solid white",borderRadius:"50%"}}/>:<span style={{fontSize:64}}>{r.e}</span>}
            </div>
            <div style={{background:"white",padding:"18px 16px 14px",boxShadow:"0 4px 20px rgba(0,0,0,.07)"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
                <div>
                  <h2 style={{margin:"0 0 6px",fontWeight:900,fontSize:20,color:"#1a1a1a"}}>{r.name}</h2>
                  <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                    <div style={{display:"flex",alignItems:"center",gap:4,background:"#FFF0E5",padding:"4px 10px",borderRadius:20}}>
                      <Star size={12} fill="#fbbf24" color="#fbbf24"/><span style={{fontWeight:800,fontSize:12,color:"#1a1a1a"}}>{r.rating}</span><span style={{fontSize:11,color:"#aaa"}}>({r.reviews})</span>
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:4,background:"#f3f4f6",padding:"4px 10px",borderRadius:20}}>
                      <Clock size={12} color="#888"/><span style={{fontWeight:700,fontSize:12,color:"#555"}}>{estDelivery(r)} min</span>
                    </div>
                    <div style={{background:r.open?"#dcfce7":"#fee2e2",padding:"4px 10px",borderRadius:20}}>
                      <span style={{fontWeight:700,fontSize:12,color:r.open?"#16a34a":"#dc2626"}}>{r.open?"✓ Ochiq":"✕ Yopiq"}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:4,marginBottom:10,fontSize:12,color:"#888"}}>
                <MapPin size={12} color={P}/><span>{r.address}</span><span style={{marginLeft:8}}><Phone size={12} color={P}/></span><span style={{marginLeft:4}}>{r.phone}</span>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:4,marginBottom:10,fontSize:12,color:"#888"}}>
                <Clock size={12} color={P}/><span>Ish vaqti: {r.hours || "09:00 - 23:00"}</span>
              </div>
              {!r.open&&<div style={{background:"#fee2e2",borderRadius:12,padding:"8px 12px",fontSize:12,color:"#dc2626",fontWeight:700,marginBottom:10}}>⚠️ Ushbu restoran hozir yopiq. Keyinroq buyurtma bering.</div>}
              {cartSubtotal>0&&cartSubtotal<r.min&&<div style={{background:"#fff3cd",borderRadius:12,padding:"8px 12px",fontSize:12,color:"#92660a",fontWeight:700,marginBottom:10}}>⚠️ Minimal buyurtma: {fmt(r.min)}. Yana {fmt(r.min-cartSubtotal)} qo'shing.</div>}
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
                {[["Yetkazma",fmt(r.fee)],["Min.",fmt(r.min)],[r.dist+" km","masofasi"]].map(([l,v])=>(
                  <div key={l} style={{background:"#fafafa",borderRadius:12,padding:"8px",textAlign:"center"}}>
                    <div style={{fontSize:10,color:"#bbb",fontWeight:600,marginBottom:2}}>{v}</div>
                    <div style={{fontSize:11,fontWeight:800,color:"#1a1a1a"}}>{l}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{background:"white",borderBottom:"1px solid #f5e6d8",padding:"12px 0 0"}}>
              <div className="hs" style={{padding:"0 16px 12px"}}>
                {menuData.categories.map(c=>(
                  <button key={c.id} onClick={()=>setMenuCat(c.name)} style={{flexShrink:0,padding:"8px 16px",borderRadius:20,border:"none",fontFamily:"inherit",fontWeight:700,fontSize:13,cursor:"pointer",transition:"all .15s",background:menuCat===c.name?P:"#f5f5f5",color:menuCat===c.name?"white":"#666"}}>
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
            <div style={{padding:"12px 16px 130px"}}>
              {menuLoading ? (
                <div style={{textAlign:"center",padding:"40px 0",color:"#aaa",fontWeight:700}}>Menyu yuklanmoqda…</div>
              ) : menuData.items.length === 0 ? (
                <div style={{textAlign:"center",padding:"40px 0",color:"#aaa"}}><div style={{fontSize:48,marginBottom:12}}>🍽️</div><div style={{fontWeight:700,fontSize:15}}>Bu restoranda hozircha menyu qo'shilmagan</div></div>
              ) : (<>
              <div style={{fontWeight:800,fontSize:16,color:"#1a1a1a",marginBottom:12}}>{menuCat} <span style={{color:"#bbb",fontSize:13,fontWeight:600}}>({menuItems.length} ta)</span></div>
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {menuItems.map(item=>{
                  const qty=cart[item.id]||0;
                  const photo=item.image_url || demoDish(r,item);
                  return (
                    <div key={item.id} style={{background:"white",borderRadius:16,padding:"12px 14px",display:"flex",alignItems:"center",gap:12,boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                      {photo ? (
                        <img src={photo} alt={item.name} onError={e=>{const fallback=demoDish(r,item);if(fallback&&e.currentTarget.getAttribute("src")!==fallback)e.currentTarget.src=fallback}} style={{width:80,height:80,borderRadius:12,objectFit:"cover",flexShrink:0}}/>
                      ) : (
                        <div style={{background:r.bg,width:58,height:58,borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:24}}>{r.e}</div>
                      )}
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontWeight:800,fontSize:13,color:"#1a1a1a",marginBottom:2,lineHeight:1.3}}>{item.name}</div>
                        <div style={{fontSize:11,color:"#aaa",marginBottom:6,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.description||""}</div>
                        {(item.gallery || []).length>0&&<div style={{fontSize:10,color:"#999",marginBottom:4}}>Albom: {item.gallery.length} ta rasm</div>}
                        <div style={{fontWeight:900,fontSize:14,color:P}}>{fmt(item.price)}</div>
                      </div>
                      <div style={{flexShrink:0}}>
                        {qty===0?(
                          <button className="ob" style={{width:34,height:34,display:"flex",alignItems:"center",justifyContent:"center"}} onClick={()=>addItem(item.id)} disabled={!r.open}>
                            <Plus size={16} color="white"/>
                          </button>
                        ):(
                          <div style={{display:"flex",alignItems:"center",gap:6}}>
                            <button onClick={()=>removeItem(item.id)} style={{width:30,height:30,borderRadius:10,background:"#f3f4f6",border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}><Minus size={14} color="#555"/></button>
                            <span style={{fontWeight:900,fontSize:14,color:"#1a1a1a",minWidth:16,textAlign:"center"}}>{qty}</span>
                            <button className="ob" style={{width:30,height:30,borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center"}} onClick={()=>addItem(item.id)}><Plus size={14} color="white"/></button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              </>)}
            </div>
            {cartCount>0&&(
              <div style={{position:"fixed",bottom:0,left:0,right:0,margin:"0 auto",width:"100%",maxWidth:isDesktop?600:480,padding:"12px 16px 24px",zIndex:100}}>
                <button className="ob" onClick={()=>setCheckoutOpen(true)} style={{width:"100%",padding:"15px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",fontSize:14,borderRadius:18,boxShadow:"0 8px 30px rgba(249,115,22,.4)"}}>
                  <div style={{background:"rgba(255,255,255,.25)",borderRadius:10,width:28,height:28,display:"flex",alignItems:"center",justifyContent:"center",fontWeight:900,fontSize:13}}>{cartCount}</div>
                  <span>Savatga o'tish</span>
                  <span>{fmt(cartSubtotal)}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  if(adminOpen && adminRole && token) {
    if(panel?.token!==token) return <main style={{padding:24}}>{panel?.error?"Panelga ulanib bo‘lmadi":"Yuklanmoqda..."} <button onClick={()=>setAdminOpen(false)}>Ortga</button></main>;
    const roleLabel = adminRole === "owner" ? "Restoran egasi" : adminRole === "courier" ? "Kuryer" : "Platforma admini";
    const visibleRestaurants=adminRole==="owner"?allowed.filter(r=>r.id===selectedId):allowed;
    const visibleOrders=panel.orders.filter(o=>adminRole!=="owner"||o.restaurant_id===selectedId).map(normalizeOrder);

    const totalOrders = visibleOrders.length;
    const totalRev = visibleOrders.reduce((s,o)=>s+o.total,0);
    const activeOrds = visibleOrders.filter(o=>o.stage<3).length;
    const adminTabs = adminRole === "admin"
      ? [["overview","📊","Ko'rsatkich"],["orders","📦","Buyurtmalar"],["restaurants","🍽️","Restoran"],["menu","➕","Menyu"],["couriers","🛵","Kuryer"],["bots","🤖","Botlar"],["promos","🎁","Promokod"]]
      : adminRole === "owner"
        ? [["overview","📊","Ko'rsatkich"],["orders","📦","Buyurtmalar"],["restaurants","🍽️","Restoran"],["menu","➕","Menyu"]]
        : [["overview","📊","Ko'rsatkich"],["orders","📦","Faol buyurtmalarim"]];
    const currentAdminTab = adminTabs.some(([id]) => id === adminTab) ? adminTab : "overview";
    return (
      <div style={W}>
        <style>{CSS}</style>
        <div style={{background:"#1a1a2e",padding:"16px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{color:"white",fontWeight:900,fontSize:18}}>{adminRole==="courier"?"Kuryer kabineti":adminRole==="owner"?"Restoran kabineti":"Admin paneli"}</div>
            <div style={{color:"rgba(255,255,255,.65)",fontWeight:700,fontSize:12,marginTop:2}}>{roleLabel}</div>
          </div>
          <button onClick={()=>setAdminOpen(false)} style={{background:"rgba(255,255,255,.15)",border:"none",borderRadius:10,width:36,height:36,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><X size={18} color="white"/></button>
        </div>
        <div style={{background:"#1a1a2e",padding:"0 16px 12px"}}>
          {toasts.map(t=><div key={t.id} role="status" style={{color:"white"}}>{t.msg}</div>)}

          {adminRole==="owner"&&(
            <select value={selectedId || ""} onChange={e=>setAdminRestaurantId(e.target.value)} style={{width:"100%",padding:"10px",borderRadius:12,border:"none",fontFamily:"inherit",fontWeight:800,marginBottom:10}}>
              {allowed.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}

        </div>
        <div className="hs" style={{background:"#1a1a2e",padding:"0 16px 16px",gap:6}}>
          {adminTabs.map(([t,e,l])=>(
            <button key={t} onClick={()=>setAdminTab(t)} style={{flexShrink:0,padding:"8px 14px",borderRadius:20,border:"none",fontFamily:"inherit",fontWeight:700,fontSize:12,cursor:"pointer",background:currentAdminTab===t?"white":"rgba(255,255,255,.12)",color:currentAdminTab===t?"#1a1a2e":"white"}}>
              {e} {l}
            </button>
          ))}
        </div>
        <div style={{padding:"16px 16px 40px"}}>
          {currentAdminTab==="overview"&&(
            <>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
                {[[totalOrders,adminRole==="courier"?"Biriktirilgan":"Jami buyurtma","📦"],[activeOrds,"Faol buyurtma","🔄"],[fmt(totalRev),"Buyurtmalar summasi","💰"],[adminRole==="courier"?courierName:visibleRestaurants.length,adminRole==="courier"?"Kuryer":adminRole==="owner"?"Mening restoran":"Restoranlar",adminRole==="courier"?"🛵":"🍽️"]].map(([v,l,e])=>(
                  <div key={l} style={{background:"white",borderRadius:16,padding:"14px",boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                    <div style={{fontSize:24,marginBottom:4}}>{e}</div>
                    <div style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>{v}</div>
                    <div style={{fontSize:11,color:"#aaa",fontWeight:600}}>{l}</div>
                  </div>
                ))}
              </div>
              <div style={{background:"white",borderRadius:16,padding:"16px",boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                <div style={{fontWeight:800,fontSize:15,marginBottom:12,color:"#1a1a1a"}}>So'nggi buyurtmalar</div>
                {visibleOrders.slice(0,5).map(o=>(
                  <div key={o.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderBottom:"1px solid #f5e6d8"}}>
                    <div>
                      <div style={{fontWeight:700,fontSize:13,color:"#1a1a1a"}}>{o.resto}</div>
                      <div style={{fontSize:11,color:"#aaa"}}>{o.items.length} ta mahsulot</div>
                    </div>
                    <div style={{textAlign:"right"}}>
                      <div style={{fontWeight:800,fontSize:13,color:P}}>{fmt(o.total)}</div>
                      <div style={{fontSize:11,background:o.stage===3?"#dcfce7":"#FFF0E5",color:o.stage===3?"#16a34a":P,padding:"2px 8px",borderRadius:20,fontWeight:700}}>{orderStatusText(o)}</div>
                    </div>
                  </div>
                ))}
                {visibleOrders.length===0&&<div style={{textAlign:"center",color:"#aaa",fontSize:13,padding:"20px 0"}}>Hali buyurtmalar yo'q</div>}
              </div>
            </>
          )}
          {currentAdminTab==="orders"&&(
            <div>
              {visibleOrders.map(o=>(
                <div key={o.id} style={{background:"white",borderRadius:16,padding:"14px",marginBottom:10,boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                    <div>
                      <div style={{fontWeight:800,fontSize:14,color:"#1a1a1a"}}>{o.resto}</div>
                      <div style={{fontSize:11,color:"#aaa"}}>{o.date.toLocaleDateString()} {o.date.toLocaleTimeString("uz-UZ",{hour:"2-digit",minute:"2-digit"})}</div>
                    </div>
                    <span style={{background:o.stage===3?"#dcfce7":"#FFF0E5",color:o.stage===3?"#16a34a":P,fontSize:11,fontWeight:800,padding:"4px 10px",borderRadius:20}}>{orderStatusText(o)}</span>
                  </div>
                  <div style={{fontSize:12,color:"#555",marginBottom:6}}>{normalizeOrderItems(o).map(i=>i.name+"×"+i.qty).join(", ") || "Mahsulot ma'lumoti yo'q"}</div>
                  <div style={{display:"flex",justifyContent:"space-between",gap:12,marginBottom:10}}><span style={{fontSize:12,color:"#888"}}>📍 {o.addr || "Manzil ko'rsatilmagan"}</span><span style={{fontWeight:900,fontSize:14,color:P,whiteSpace:"nowrap"}}>{fmt(o.total)}</span></div>
                  {adminRole==="courier"&&restaurantForOrder(o)&&(
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
                      <a href={`tel:${restaurantForOrder(o).phone || ""}`} style={{textAlign:"center",padding:"10px",borderRadius:12,background:"#dcfce7",color:"#16a34a",fontWeight:900,fontSize:12,textDecoration:"none"}}>Restoranga telefon</a>
                      <a href={`sms:${restaurantForOrder(o).phone || ""}`} style={{textAlign:"center",padding:"10px",borderRadius:12,background:"#eff6ff",color:"#2563eb",fontWeight:900,fontSize:12,textDecoration:"none"}}>SMS / chat</a>
                    </div>
                  )}
                  {adminRole==="courier" ? <a href="https://t.me/dasturxon_kuryer_bot">Kuryer botida davom etish</a>
                    : o.stage<2 && <button className="ob" onClick={()=>updateOrder(o.id,o.stage+1)}>{o.stage===0?"Tayyorlashni boshlash":"Tayyor, kuryer chaqirish"}</button>}

                </div>
              ))}
              {visibleOrders.length===0&&<div style={{textAlign:"center",color:"#aaa",fontSize:14,padding:"40px 0"}}>{adminRole==="courier" ? "Bu kuryerga hali zakas biriktirilmagan" : "Hali buyurtmalar yo'q"}</div>}
            </div>
          )}
          {currentAdminTab==="restaurants"&&(
            <div>
              {visibleRestaurants.map(r=>(
                <div key={r.id} style={{background:"white",borderRadius:16,padding:"14px",marginBottom:10,boxShadow:"0 2px 10px rgba(0,0,0,.06)",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                  <div style={{background:r.bg,width:48,height:48,borderRadius:14,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:22}}>{r.e}</div>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:800,fontSize:14,color:"#1a1a1a"}}>{r.name}</div>
                    <div style={{fontSize:12,color:"#aaa"}}>{r.address}</div>
                    <div style={{display:"flex",gap:6,marginTop:4}}>
                      <span style={{fontSize:11,color:"#888"}}>⭐ {r.rating}</span>
                      <span style={{fontSize:11,color:"#888"}}>· {r.reviews} sharh</span>
                    </div>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:6}}>
                    <button onClick={()=>updateRestaurantMeta(r.id,{is_open:!r.open})} style={{background:r.open?"#dcfce7":"#fee2e2",border:"none",borderRadius:20,padding:"4px 10px",fontSize:11,fontWeight:700,color:r.open?"#16a34a":"#dc2626",cursor:"pointer",fontFamily:"inherit"}}>
                      {r.open?"Ochiq":"Yopiq"}
                    </button>
                  </div>
                  <div style={{width:"100%",gridColumn:"1/-1",marginTop:10}}>
                    <label style={{display:"block",fontSize:11,fontWeight:900,color:"#888",marginBottom:6}}>Ish vaqti</label>
                    <input key={r.hours} defaultValue={r.hours} onBlur={e=>{if(e.target.value!==r.hours)updateRestaurantMeta(r.id,{work_hours:e.target.value})}}/>
                  </div>
                </div>
              ))}
            </div>
          )}
          {currentAdminTab==="menu"&&(
            <div>
              <div style={{background:"white",borderRadius:16,padding:"16px",marginBottom:12,boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                <div style={{fontWeight:900,fontSize:16,color:"#1a1a1a",marginBottom:10}}>Restoran egasi menyusi</div>
                <select value={selectedId || ""} onChange={e=>{setAdminRestaurantId(e.target.value);setEditingItemId(null);setNewItem({ name:"", description:"", price:"", category:"", image:"", gallery:"" });}} style={{width:"100%",padding:"12px",borderRadius:12,border:"1px solid #eadcc8",fontFamily:"inherit",fontWeight:800,marginBottom:12}}>
                  {visibleRestaurants.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <div style={{display:"flex",gap:8}}>
                  <input value={newCategory} onChange={e=>setNewCategory(e.target.value)} placeholder="Yangi bo'lim nomi" style={{flex:1}}/>
                  <button className="ob" onClick={addAdminCategory} style={{padding:"10px 14px",borderRadius:12,fontSize:13}}>Qo'shish</button>
                </div>
              </div>
              <div style={{background:"white",borderRadius:16,padding:"16px",marginBottom:12,boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                <div style={{fontWeight:800,fontSize:15,color:"#1a1a1a",marginBottom:12}}>{editingItemId ? "Taomni tahrirlash" : "Taom qo'shish"}</div>
                <input value={newItem.name} onChange={e=>setNewItem(p=>({...p,name:e.target.value}))} placeholder="Taom nomi" style={{width:"100%",marginBottom:8}}/>
                <input value={newItem.price} onChange={e=>setNewItem(p=>({...p,price:e.target.value}))} placeholder="Narx, masalan 25000" inputMode="numeric" style={{width:"100%",marginBottom:8}}/>
                <textarea value={newItem.description} onChange={e=>setNewItem(p=>({...p,description:e.target.value}))} placeholder="Qisqa izoh" rows={2} style={{width:"100%",marginBottom:8}}/>
                <input value={newItem.image} onChange={e=>setNewItem(p=>({...p,image:e.target.value}))} placeholder="Asosiy rasm URL" style={{width:"100%",marginBottom:8}}/>
                <input type="file" accept="image/*" onChange={async e=>{const urls=await readImageFiles(e.target.files||[]);if(urls[0])setNewItem(p=>({...p,image:urls[0]}));}} style={{width:"100%",marginBottom:8,fontSize:12}}/>
                <textarea value={newItem.gallery} onChange={e=>setNewItem(p=>({...p,gallery:e.target.value}))} placeholder={"Albom rasmlari URLlari\nHar qatorga bittadan"} rows={3} style={{width:"100%",marginBottom:8}}/>
                <input type="file" accept="image/*" multiple onChange={async e=>{const urls=await readImageFiles(e.target.files||[]);if(urls.length)setNewItem(p=>({...p,gallery:[p.gallery,...urls].filter(Boolean).join("\n")}));}} style={{width:"100%",marginBottom:8,fontSize:12}}/>
                <select value={newItem.category || selectedAdminMenu.categories[0]?.name || ""} onChange={e=>setNewItem(p=>({...p,category:e.target.value}))} style={{width:"100%",padding:"12px",borderRadius:12,border:"1px solid #eadcc8",fontFamily:"inherit",fontWeight:800,marginBottom:12}}>
                  {selectedAdminMenu.categories.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
                <button className="ob" onClick={addAdminItem} style={{width:"100%",padding:"13px",fontSize:14,borderRadius:14}}>{editingItemId ? "O'zgarishni saqlash" : "Taomni menyuga qo'shish"}</button>
                {editingItemId&&<button onClick={()=>{setEditingItemId(null);setNewItem({ name:"", description:"", price:"", category:"", image:"", gallery:"" });}} style={{width:"100%",marginTop:8,padding:"11px",borderRadius:12,border:"none",background:"#f5f5f5",fontFamily:"inherit",fontWeight:800,cursor:"pointer"}}>Bekor qilish</button>}
              </div>
              <div style={{fontWeight:800,fontSize:15,color:"#1a1a1a",marginBottom:10}}>Menyu ko'rinishi</div>
              {selectedAdminMenu.categories.map(c=>(
                <div key={c.id} style={{background:"white",borderRadius:16,padding:"14px",marginBottom:10,boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                  <div style={{fontWeight:900,fontSize:14,color:P,marginBottom:8}}>{c.name}</div>
                  {selectedAdminMenu.items.filter(i=>i.category_id===c.id).map(i=>(
                    <div key={i.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"6px 0",borderTop:"1px solid #f5e6d8"}}>
                      {i.image_url&&<img src={i.image_url} alt="" style={{width:42,height:42,borderRadius:10,objectFit:"cover",flexShrink:0}}/>}
                      <div style={{flex:1}}>
                        <div style={{fontWeight:800,fontSize:13,color:"#1a1a1a"}}>{i.name}</div>
                        <div style={{fontSize:11,color:"#aaa"}}>{i.description}</div>
                        {(i.gallery || []).length>0&&<div style={{fontSize:10,color:"#999",marginTop:2}}>Albom: {i.gallery.length} ta rasm</div>}
                      </div>
                      <div style={{textAlign:"right"}}>
                        <div style={{fontWeight:900,fontSize:13,color:P,whiteSpace:"nowrap",marginBottom:6}}>{fmt(i.price)}</div>
                        <button onClick={()=>editAdminItem(i)} style={{border:"none",borderRadius:10,padding:"5px 8px",background:"#FFF0E5",color:P,fontFamily:"inherit",fontWeight:900,fontSize:11,cursor:"pointer",marginRight:4}}>Edit</button>
                        <button onClick={()=>deleteAdminItem(i.id)} style={{border:"none",borderRadius:10,padding:"5px 8px",background:"#fee2e2",color:"#dc2626",fontFamily:"inherit",fontWeight:900,fontSize:11,cursor:"pointer"}}>O'chir</button>
                      </div>
                    </div>
                  ))}
                  {selectedAdminMenu.items.filter(i=>i.category_id===c.id).length===0&&<div style={{fontSize:12,color:"#aaa"}}>Bu bo'limda hali taom yo'q</div>}
                </div>
              ))}
            </div>
          )}
          {currentAdminTab==="couriers"&&<StaffList type="/api/couriers" token={token}/>}

          {currentAdminTab==="bots"&&<p><a href="https://t.me/dasturxon_app_bot">Dasturxon</a> | <a href="https://t.me/dasturxon_kuryer_bot">Kuryer boti</a></p>}
          {currentAdminTab==="promos"&&<StaffList type="/api/admin/promos" token={token}/>}

        </div>
      </div>
    );
  }

  return (
    <div style={W}>
      <style>{CSS}</style>

      {toasts.map(t=>(
        <div key={t.id} style={{position:"fixed",top:80,left:0,right:0,margin:"0 auto",width:"fit-content",maxWidth:"88%",background:t.type==="err"?"#dc2626":"#1a1a2e",color:"white",padding:"10px 20px",borderRadius:20,fontSize:13,fontWeight:700,zIndex:9999,textAlign:"center",boxShadow:"0 4px 20px rgba(0,0,0,.3)",transition:"all .3s"}}>
          {t.msg}
        </div>
      ))}

      {reviewOpen&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:500,display:"flex",alignItems:"flex-end",justifyContent:"center"}}>
          <div style={{background:"white",borderRadius:"24px 24px 0 0",padding:"24px 20px 40px",width:"100%",maxWidth:480}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
              <div style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>Buyurtmani baholang</div>
              <button disabled={reviewSaving} onClick={()=>setReviewOpen(null)} style={{background:"#f5f5f5",border:"none",borderRadius:10,width:34,height:34,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}><X size={18}/></button>
            </div>
            <div style={{marginBottom:16}}>
              <div style={{fontWeight:700,fontSize:14,color:"#555",marginBottom:8}}>Restoran ({reviewOpen.resto})</div>
              <div style={{display:"flex",gap:8}}>
                {[1,2,3,4,5].map(s=><button key={s} onClick={()=>setStarRest(s)} style={{background:"none",border:"none",cursor:"pointer",fontSize:28,opacity:s<=starRest?1:0.25}}>⭐</button>)}
              </div>
            </div>
            <div style={{marginBottom:16}}>
              <div style={{fontWeight:700,fontSize:14,color:"#555",marginBottom:8}}>Kuryer</div>
              <div style={{display:"flex",gap:8}}>
                {[1,2,3,4,5].map(s=><button key={s} onClick={()=>setStarCourier(s)} style={{background:"none",border:"none",cursor:"pointer",fontSize:28,opacity:s<=starCourier?1:0.25}}>⭐</button>)}
              </div>
            </div>
            <div style={{marginBottom:16}}>
              <div style={{fontWeight:700,fontSize:14,color:"#555",marginBottom:8}}>Tezkor teglar</div>
              <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                {REVIEW_TAGS.map(t=>(
                  <button key={t} onClick={()=>setReviewTags(prev=>prev.includes(t)?prev.filter(x=>x!==t):[...prev,t])}
                    style={{padding:"6px 14px",borderRadius:20,border:`1.5px solid ${reviewTags.includes(t)?P:"#e5e5e5"}`,background:reviewTags.includes(t)?"#FFF0E5":"white",color:reviewTags.includes(t)?P:"#555",fontFamily:"inherit",fontWeight:700,fontSize:12,cursor:"pointer"}}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div style={{marginBottom:20}}>
              <textarea value={reviewText} onChange={e=>setReviewText(e.target.value)} placeholder="Batafsil fikr (ixtiyoriy)..." rows={2} style={{width:"100%"}}/>
            </div>
            <button className="ob" onClick={submitReview} disabled={!starRest||reviewSaving} style={{width:"100%",padding:"14px",fontSize:15,borderRadius:16}}>
              Yuborish ⭐
            </button>
          </div>
        </div>
      )}

      {miniNotice&&!token&&<div role="status" style={{padding:12,background:"#fff2df",color:"#633c18"}}>{miniNotice}</div>}
      {tab==="home"&&(
        <>
          {isDesktop ? (
            <div style={{background:"white",position:"sticky",top:0,zIndex:100,boxShadow:"0 1px 12px rgba(0,0,0,.06)",padding:"16px 0"}}>
              <div style={{maxWidth:1100,margin:"0 auto",padding:"0 24px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:18}}>
                <div onClick={()=>{setHomeCat("all");setHomeQ("");}} style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",flexShrink:0}}>
                  <img src="./dasturxon.svg" alt="" width="50" height="35"/>
                  <span style={{fontWeight:900,fontSize:22,color:"#101013"}}>Dasturxon</span>
                </div>
                <button onClick={getLocation} style={{display:"flex",alignItems:"center",gap:10,background:"none",border:"none",cursor:"pointer",fontFamily:"inherit",minWidth:0,maxWidth:460,padding:"0 8px"}}>
                  <MapPin size={18} color={P} strokeWidth={2.5} style={{flexShrink:0}}/>
                  <span style={{display:"flex",flexDirection:"column",alignItems:"flex-start",minWidth:0}}>
                    <span style={{fontSize:12,color:"#888",fontWeight:700,lineHeight:1.2}}>{activeAddr.label}</span>
                    <span style={{fontWeight:900,fontSize:16,color:"#1a1a1a",whiteSpace:"nowrap",maxWidth:360,overflow:"hidden",textOverflow:"ellipsis",lineHeight:1.3}}>{activeAddr.addr.includes("(")?activeAddr.addr.split("(")[0].trim():activeAddr.addr}</span>
                  </span>
                  {locLoading?<RefreshCw size={14} color={P}/>:<ChevronRight size={15} color="#aaa"/>}
                </button>
                <button onClick={()=>setTab("profile")} style={{background:P,border:"none",borderRadius:14,width:46,height:46,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0}}>
                  <User size={18} color="white"/>
                </button>
              </div>
            </div>
          ) : (
          <div style={SH}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",maxWidth:isDesktop?1100:"100%",margin:"0 auto",width:"100%"}}>
              <img src="./dasturxon.svg" alt="Dasturxon" width="46" height="32"/>
              <div style={{flex:1,minWidth:0,margin:"0 12px"}}>
                <div style={{display:"flex",alignItems:"center",gap:4,color:"#888",fontSize:12,marginBottom:2}}>
                  <MapPin size={12} color={P} strokeWidth={2.5}/>
                  <span>{activeAddr.label}</span>
                </div>
                <button onClick={getLocation} style={{display:"flex",alignItems:"center",gap:4,background:"none",border:"none",cursor:"pointer",padding:0,fontFamily:"inherit",maxWidth:"100%",overflow:"hidden"}}>
                  <span style={{fontWeight:900,fontSize:16,color:"#1a1a1a",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:220}}>{activeAddr.addr.includes("(")?activeAddr.addr.split("(")[0].trim():activeAddr.addr}</span>
                  {locLoading?<RefreshCw size={14} color={P}/>:<ChevronRight size={15} color="#aaa"/>}
                </button>
              </div>
              <div style={{display:"flex",gap:8}}>
                <button onClick={()=>changeTab("profile")} style={{background:P,border:"none",borderRadius:12,width:38,height:38,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
                  <User size={18} color="white"/>
                </button>
              </div>
            </div>
          </div>
          )}

          <div style={{padding:isDesktop?"18px 16px 4px":"14px 16px 4px",maxWidth:isDesktop?1100:"100%",margin:"0 auto",width:"100%"}}>
            <div style={{display:"flex",gap:10}}>
              <div style={{flex:1,display:"flex",alignItems:"center",gap:10,background:"white",borderRadius:16,padding:"12px 16px",boxShadow:"0 2px 12px rgba(0,0,0,.06)"}}>
                <Search size={18} color="#ccc"/>
                <input type="text" value={homeQ} onChange={e=>setHomeQ(e.target.value)} placeholder="Restoran yoki taom..." style={{border:"none",outline:"none",flex:1,fontSize:14,fontFamily:"inherit",background:"transparent",color:"#1a1a1a",padding:0}}/>
                {homeQ&&<button onClick={()=>setHomeQ("")} style={{border:"none",background:"none",cursor:"pointer",color:"#aaa",fontSize:16,lineHeight:1}}>✕</button>}
              </div>
              <button style={{background:"white",border:"none",borderRadius:16,width:46,height:46,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",boxShadow:"0 2px 12px rgba(0,0,0,.06)"}} onClick={()=>addToast("Filter tez orada!")}>
                <Filter size={18} color={P}/>
              </button>
            </div>
          </div>

          {!homeQ&&(
            <div style={{margin:"14px auto 4px",padding:"0 16px",maxWidth:isDesktop?1100:"100%",width:"100%"}}>
              <div style={{background:"linear-gradient(135deg,#c0370a,#F97316 50%,#fbbf24)",borderRadius:20,padding:isDesktop?"32px 36px":"20px",position:"relative",overflow:"hidden",cursor:"pointer"}} onClick={()=>changeTab("search")}>
                <div style={{position:"absolute",right:-20,top:-20,fontSize:isDesktop?140:90,opacity:.12}}>🎉</div>
                <div style={{position:"absolute",right:isDesktop?50:20,top:"50%",transform:"translateY(-50%)",fontSize:isDesktop?72:48}}>🍽️</div>
                <div style={{color:"rgba(255,255,255,.8)",fontSize:isDesktop?13:11,fontWeight:700,marginBottom:4,letterSpacing:1}}>DASTURXON</div>
                <div style={{color:"white",fontSize:isDesktop?28:18,fontWeight:900,lineHeight:1.25,marginBottom:8}}>Shahrisabzda bugun<br/>nima yeymiz?</div>
                <div style={{background:"rgba(255,255,255,.22)",display:"inline-block",padding:"6px 14px",borderRadius:20,color:"white",fontSize:12,fontWeight:800}}>Taom izlash →</div>
              </div>
            </div>
          )}

          <div style={{marginTop:14,marginBottom:4,maxWidth:isDesktop?1100:"100%",marginLeft:"auto",marginRight:"auto",width:"100%"}}>
            <div className="hs" style={{padding:"0 16px 4px",flexWrap:isDesktop?"wrap":"nowrap"}}>
              {CATS.map(c=>(
                <button key={c.id} onClick={()=>setHomeCat(c.id)} style={{flexShrink:0,display:"flex",flexDirection:"column",alignItems:"center",gap:4,padding:"10px 12px",borderRadius:16,border:homeCat===c.id?`2px solid ${P}`:"2px solid transparent",background:homeCat===c.id?"#FFF0E5":"white",cursor:"pointer",transition:"all .15s",boxShadow:homeCat===c.id?"none":"0 2px 8px rgba(0,0,0,.05)"}}>
                  <span style={{fontSize:20}}>{c.e}</span>
                  <span style={{fontSize:11,fontWeight:700,color:homeCat===c.id?P:"#666",whiteSpace:"nowrap"}}>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{padding:"6px 16px 2px",display:"flex",gap:8,maxWidth:isDesktop?1100:"100%",margin:"0 auto",width:"100%"}}>
            {[["distance","📍 Yaqin"],["rating","⭐ Reyting"],["fee","💰 Arzon"]].map(([s,l])=>(
              <button key={s} onClick={()=>setSortBy(s)} style={{padding:"6px 12px",borderRadius:20,border:"none",background:sortBy===s?"#1a1a2e":"white",color:sortBy===s?"white":"#888",fontFamily:"inherit",fontWeight:700,fontSize:11,cursor:"pointer",boxShadow:"0 2px 8px rgba(0,0,0,.05)"}}>
                {l}
              </button>
            ))}
          </div>

          <div style={{padding:"10px 16px 100px",maxWidth:isDesktop?1100:"100%",margin:"0 auto",width:"100%"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
              <span style={{fontWeight:900,fontSize:17,color:"#1a1a1a"}}>{homeCat==="all"&&!homeQ?"Restoranlar":"Natijalar"}</span>
              <span style={{background:"#FFF0E5",color:P,fontSize:12,fontWeight:800,padding:"2px 10px",borderRadius:20}}>{filteredHome.length} ta</span>
            </div>
            {offline && <p role="alert">Serverga ulanib bo‘lmadi. <button onClick={()=>location.reload()}>Qayta urinish</button></p>}
            {!offline&&!loading&&filteredHome.length===0&&<div style={{textAlign:"center",padding:"40px 0",color:"#bbb"}}><div style={{fontSize:48,marginBottom:12}}>😕</div><div style={{fontWeight:700,fontSize:16,color:"#777"}}>Topilmadi</div></div>}
            {loading ? (
              <div style={{gridColumn:"1/-1",textAlign:"center",padding:"40px 0"}}>
                <div style={{fontSize:36,marginBottom:12}}>🍽️</div>
                <div style={{fontWeight:700,color:"#aaa"}}>Yuklanmoqda...</div>
              </div>
            ) : null}
            <div style={{display:"grid",gridTemplateColumns:isDesktop?"repeat(auto-fill,minmax(220px,1fr))":"1fr 1fr",gap:isDesktop?16:12}}>
              {filteredHome.map(r=><RestoCard key={r.id} r={r}/>)}
            </div>
          </div>
        </>
      )}

      {tab==="search"&&(
        <>
          <div style={SH}>
            <div style={{fontWeight:900,fontSize:18,color:"#1a1a1a",marginBottom:12}}>🔍 Qidiruv</div>
            <div style={{display:"flex",alignItems:"center",gap:10,background:"#f5f0eb",borderRadius:16,padding:"12px 16px"}}>
              <Search size={18} color={P}/>
              <input type="text" autoFocus value={searchQ} onChange={e=>setSearchQ(e.target.value)} placeholder="Restoran, taom turi..." style={{border:"none",outline:"none",flex:1,fontSize:14,fontFamily:"inherit",background:"transparent",color:"#1a1a1a",padding:0}}/>
              {searchQ&&<button onClick={()=>setSearchQ("")} style={{border:"none",background:"none",cursor:"pointer",color:"#aaa",fontSize:16,lineHeight:1}}>✕</button>}
            </div>
          </div>
          {!searchQ&&(
            <div style={{padding:"14px 16px 4px"}}>
              <div style={{fontWeight:900,fontSize:15,color:"#1a1a1a",marginBottom:10}}>Kategoriyalar</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginBottom:18}}>
                {CATS.filter(c=>c.id!=="all").map(c=>(
                  <button key={c.id} onClick={()=>{setHomeCat(c.id);setTab("home");}} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:5,background:"white",border:"none",borderRadius:14,padding:"12px 6px",cursor:"pointer",boxShadow:"0 2px 8px rgba(0,0,0,.05)"}}>
                    <span style={{fontSize:24}}>{c.e}</span><span style={{fontWeight:700,fontSize:11,color:"#1a1a1a",textAlign:"center"}}>{c.label}</span>
                  </button>
                ))}
              </div>
              <div style={{fontWeight:900,fontSize:15,color:"#1a1a1a",marginBottom:10}}>Barcha restoranlar</div>
            </div>
          )}
          <div style={{padding:"0 16px 100px"}}>
            {searchQ&&<div style={{fontWeight:700,fontSize:13,color:"#888",marginBottom:12}}>{filteredSearch.length} natija</div>}
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              {(searchQ?filteredSearch:sorted).map(r=>(
                <div key={r.id} className="cd" onClick={()=>openResto(r)} style={{background:"white",borderRadius:16,display:"flex",alignItems:"center",gap:12,padding:"12px 14px",boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                  <div style={{background:r.bg,width:54,height:54,borderRadius:14,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:24}}>{r.e}</div>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:800,fontSize:14,color:"#1a1a1a"}}>{r.name}</div>
                    <div style={{display:"flex",alignItems:"center",gap:4,marginTop:3}}>
                      <Star size={11} fill="#fbbf24" color="#fbbf24"/>
                      <span style={{fontSize:12,fontWeight:700,color:"#1a1a1a"}}>{r.rating}</span>
                      <span style={{fontSize:11,color:"#bbb"}}>·</span>
                      <span style={{fontSize:11,color:"#888"}}>{estDelivery(r)} min</span>
                      <span style={{fontSize:11,color:"#bbb"}}>·</span>
                      <span style={{fontSize:11,color:"#888"}}>{r.dist} km</span>
                    </div>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4}}>
                    <span style={{background:r.open?"#dcfce7":"#fee2e2",color:r.open?"#16a34a":"#dc2626",fontSize:11,fontWeight:700,padding:"2px 8px",borderRadius:20}}>{r.open?"Ochiq":"Yopiq"}</span>
                    <span style={{fontSize:11,color:"#aaa"}}>{fmt(r.fee)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {tab==="orders"&&(
        <>
          <div style={SH}><div style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>📦 Buyurtmalarim</div></div>
          <div style={{padding:"16px 16px 100px"}}>
            {orders.filter(o=>o.stage<3).length>0&&(
              <div style={{marginBottom:20}}>
                <div style={{fontWeight:800,fontSize:15,color:"#1a1a1a",marginBottom:10}}>🔄 Faol buyurtmalar</div>
                {orders.filter(o=>o.stage<3).map(o=>(
                  <div key={o.id} className="cd" onClick={()=>{setTrackingOrder(o.id);setView("tracking");}} style={{background:"white",borderRadius:16,padding:"14px",marginBottom:10,boxShadow:"0 4px 16px rgba(0,0,0,.07)",border:`1.5px solid ${P}`}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                      <div style={{fontWeight:800,fontSize:14,color:"#1a1a1a"}}>{o.resto}</div>
                      <span style={{background:"#FFF0E5",color:P,fontSize:11,fontWeight:800,padding:"4px 10px",borderRadius:20}}>{orderStatusText(o)}</span>
                    </div>
                    <div style={{background:"#f5e6d8",borderRadius:20,height:6,overflow:"hidden",marginBottom:6}}>
                      <div style={{background:P,width:((trackingStep(o)+1)/trackingSteps.length*100)+"%",height:"100%",borderRadius:20,transition:"width 1s"}}/>
                    </div>
                    <div style={{fontSize:13,color:P,fontWeight:800}}>Buyurtmani kuzatish →</div>
                  </div>
                ))}
              </div>
            )}
            {orders.filter(o=>o.stage===3).length>0&&(
              <div>
                <div style={{fontWeight:800,fontSize:15,color:"#1a1a1a",marginBottom:10}}>✅ Yetkazilgan</div>
                {orders.filter(o=>o.stage===3).map(o=>(
                  <div key={o.id} style={{background:"white",borderRadius:16,padding:"14px",marginBottom:10,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
                    <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
                      <div style={{background:o.restoBg,width:44,height:44,borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>{o.restoE}</div>
                      <div style={{flex:1}}>
                        <div style={{fontWeight:800,fontSize:14,color:"#1a1a1a"}}>{o.resto}</div>
                        <div style={{fontSize:11,color:"#aaa"}}>{o.date.toLocaleDateString("uz-UZ")}</div>
                      </div>
                      <div style={{fontWeight:900,fontSize:15,color:P}}>{fmt(o.total)}</div>
                    </div>
                    <div style={{fontSize:12,color:"#888",marginBottom:10}}>{o.items.map(i=>i.name+"×"+i.qty).join(" · ")}</div>
                    {o.reviewed?(
                      <div style={{display:"flex",gap:4,alignItems:"center"}}>
                        {Array(o.rating).fill(0).map((_,i)=><span key={i} style={{fontSize:14}}>⭐</span>)}
                        <span style={{fontSize:12,color:"#aaa",marginLeft:4}}>Baholagan</span>
                      </div>
                    ):(
                      <div style={{display:"flex",gap:8}}>
                        <button className="ob" onClick={()=>{setReviewOpen(o);setStarRest(0);setStarCourier(0);setReviewTags([]);setReviewText("");}} style={{flex:1,padding:"10px",fontSize:12,borderRadius:12}}>⭐ Baholash</button>
                        <button onClick={()=>{const r=restaurants.find(x=>x.name===o.resto);if(r)openResto(r);}} style={{flex:1,padding:"10px",borderRadius:12,border:`1.5px solid ${P}`,background:"white",color:P,fontFamily:"inherit",fontWeight:800,fontSize:12,cursor:"pointer"}}>Qayta buyurtma</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {orders.length===0&&(
              <div style={{textAlign:"center",padding:"60px 20px"}}>
                <div style={{fontSize:72,marginBottom:16}}>🛍️</div>
                <div style={{fontWeight:900,fontSize:20,color:"#1a1a1a",marginBottom:8}}>Buyurtmalar yo'q</div>
                <div style={{fontSize:14,color:"#aaa",marginBottom:28}}>Sevimli restoranlardan buyurtma qiling</div>
                <button className="ob" onClick={()=>setTab("home")} style={{padding:"14px 32px",fontSize:15}}>Restoranlarni ko'rish</button>
              </div>
            )}
          </div>
        </>
      )}

      {tab==="profile"&&(
        <>
          <div style={SH}><div style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>👤 Profil</div></div>
          <div style={{padding:"16px 16px 100px"}}>
            <div style={{background:"white",borderRadius:20,padding:"20px",marginBottom:14,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
              <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:16}}>
                <div style={{width:66,height:66,borderRadius:22,background:`linear-gradient(145deg,${P},#fbbf24)`,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                  <span style={{fontSize:26,fontWeight:900,color:"white"}}>{(userName||"?").substring(0,2).toUpperCase()}</span>
                </div>
                <div style={{flex:1}}>
                  {editProfile?(
                    <div>
                      <input type="text" defaultValue={userName} onBlur={e=>{
                        const newName = e.target.value.trim();
                        if(newName && newName !== userName){
                          api.patch ? null : null; // placeholder
                          fetch(API+"/api/auth/profile",{method:"PUT",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({name:newName})}).then(r=>r.json()).then(u=>{setUser(prev=>({...prev,name:u.name||newName}));localStorage.setItem("dx_user",JSON.stringify({...user,name:u.name||newName}));addToast("Saqlandi ✓");}).catch(()=>{});
                        }
                      }} style={{marginBottom:6,fontSize:15,fontWeight:800}} placeholder="Ismingiz"/>
                      <input type="tel" value={userPhone} readOnly style={{fontSize:13,opacity:0.6}} placeholder="Telefon"/>
                    </div>
                  ):(
                    <div>
                      <div style={{fontWeight:900,fontSize:19,color:"#1a1a1a"}}>{userName}</div>
                      <div style={{fontSize:13,color:"#aaa",marginTop:2}}>{userPhone}</div>
                    </div>
                  )}
                </div>
                <button onClick={()=>setEditProfile(!editProfile)} style={{background:"#f5f5f5",border:"none",borderRadius:10,width:34,height:34,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}}>
                  {editProfile?<CheckCircle size={16} color="#22c55e"/>:<Edit3 size={15} color="#888"/>}
                </button>
              </div>
              <div style={{background:"#FFF0E5",borderRadius:14,padding:"12px 16px",display:"flex",alignItems:"center",gap:8}}>
                <span style={{fontSize:20}}>🎁</span>
                <div style={{flex:1}}>
                  <div style={{fontWeight:800,fontSize:13,color:"#1a1a1a"}}>{userBonus} bonus ball</div>
                  <div style={{fontSize:11,color:"#aaa"}}>Har 100 so'mda 1 ball yig'iladi</div>
                </div>
                <button onClick={()=>addToast("Bonus tizimi tez orada!")} style={{background:P,border:"none",borderRadius:10,padding:"6px 12px",color:"white",fontSize:11,fontWeight:800,cursor:"pointer",fontFamily:"inherit"}}>Ishlatish</button>
              </div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginBottom:14}}>
              {[[orders.length,"Buyurtma","📦"],[favs.size,"Sevimli","❤️"],[orders.filter(o=>o.reviewed).length,"Sharh","⭐"]].map(([v,l,e])=>(
                <div key={l} style={{background:"white",borderRadius:16,padding:"14px 8px",textAlign:"center",boxShadow:"0 2px 10px rgba(0,0,0,.06)"}}>
                  <div style={{fontSize:22,marginBottom:4}}>{e}</div>
                  <div style={{fontWeight:900,fontSize:18,color:"#1a1a1a"}}>{v}</div>
                  <div style={{fontSize:11,color:"#bbb",fontWeight:600}}>{l}</div>
                </div>
              ))}
            </div>
            <div style={{background:"white",borderRadius:20,padding:"4px 16px",marginBottom:14,boxShadow:"0 4px 16px rgba(0,0,0,.07)"}}>
              {adminRole && <div className="pr" onClick={()=>setAdminOpen(true)}><div style={{display:"flex",alignItems:"center",gap:12}}><div style={{width:36,height:36,borderRadius:10,background:"#FFF0E5",display:"flex",alignItems:"center",justifyContent:"center"}}>⚙️</div><span style={{fontWeight:700,fontSize:14,color:"#1a1a1a"}}>Admin / Restoran paneli</span></div><ChevronRight size={18} color="#ddd"/></div>}
              <div className="pr"><div style={{display:"flex",alignItems:"center",gap:12}}><div style={{width:36,height:36,borderRadius:10,background:"#FFF0E5",display:"flex",alignItems:"center",justifyContent:"center"}}><MapPin size={17} color={P}/></div><span style={{fontWeight:700,fontSize:14,color:"#1a1a1a"}}>Manzillarim</span></div><ChevronRight size={18} color="#ddd"/></div>
              <div className="pr"><div style={{display:"flex",alignItems:"center",gap:12}}><div style={{width:36,height:36,borderRadius:10,background:"#FFF0E5",display:"flex",alignItems:"center",justifyContent:"center"}}><CreditCard size={17} color={P}/></div><span style={{fontWeight:700,fontSize:14,color:"#1a1a1a"}}>To'lov usullari</span></div><ChevronRight size={18} color="#ddd"/></div>
              <div className="pr" style={{borderBottom:"none"}} onClick={()=>{localStorage.removeItem("dx_token");localStorage.removeItem("dx_user");setToken(null);setUser(null);setPanel(null);setOrders([]);setCustomMenus({});setView("main");addToast("Chiqdingiz");}}>
                <div style={{display:"flex",alignItems:"center",gap:12}}><div style={{width:36,height:36,borderRadius:10,background:"#FEE2E2",display:"flex",alignItems:"center",justifyContent:"center"}}><LogOut size={17} color="#ef4444"/></div><span style={{fontWeight:700,fontSize:14,color:"#ef4444"}}>Chiqish</span></div>
                <ChevronRight size={18} color="#fca5a5"/>
              </div>
            </div>
            <div style={{textAlign:"center",fontSize:12,color:"#ccc"}}>Dasturxon v2.0 · Shahrisabz © 2026</div>
          </div>
        </>
      )}

      {bottomNav}
    </div>
  );
}
