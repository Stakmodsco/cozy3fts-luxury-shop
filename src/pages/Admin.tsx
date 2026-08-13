import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Mail, ShoppingCart, Package, Plus, Pencil, Trash2, X, GripVertical, Eye, EyeOff, Upload, LogOut } from "lucide-react";

const ORDER_STATUSES = ["processing", "packed", "shipped", "delivered", "cancelled"] as const;

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  message: string;
  read: boolean;
  created_at: string;
}

interface Order {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  total: number;
  order_status: string;
  payment_status: string;
  created_at: string;
}

interface ProductRow {
  id: string;
  name: string;
  price: number;
  category: string;
  thrift_category: string | null;
  tag: string | null;
  source_tag: string | null;
  sizes: string[];
  image_url: string;
  image_alt: string | null;
  description: string;
  published: boolean;
  stock: number;
  display_order: number;
}

const emptyProduct: ProductRow = {
  id: "",
  name: "",
  price: 0,
  category: "men",
  thrift_category: null,
  tag: null,
  source_tag: "brand-new",
  sizes: [],
  image_url: "",
  image_alt: null,
  description: "",
  published: true,
  stock: 10,
  display_order: 0,
};

export default function Admin() {
  const [session, setSession] = useState<import("@supabase/supabase-js").Session | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [claiming, setClaiming] = useState(false);
  const [activeTab, setActiveTab] = useState<"orders" | "messages" | "products">("products");
  const [orders, setOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // --- Auth: real staff sign-in + admin role check ---
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setIsAdmin(null);
      return;
    }
    supabase
      .rpc("has_role", { _user_id: session.user.id, _role: "admin" })
      .then(({ data, error }) => setIsAdmin(!error && data === true));
  }, [session?.user?.id]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    if (mode === "signup") {
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: `${window.location.origin}/admin` },
      });
      setSigningIn(false);
      if (error) toast.error(error.message);
      else toast.success("Account created. Sign in to continue.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setSigningIn(false);
    if (error) toast.error(error.message);
    else toast.success("Welcome back!");
  };

  const claimAdmin = async () => {
    setClaiming(true);
    const { data, error } = await supabase.rpc("claim_first_admin");
    setClaiming(false);
    if (error || data !== true) {
      toast.error("Admin access is already assigned. Ask an existing admin to add you.");
      return;
    }
    setIsAdmin(true);
    toast.success("Admin access granted to this account.");
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setOrders([]);
    setMessages([]);
    setProducts([]);
  };

  const invokeFn = useCallback(
    async (fn: "admin-products" | "admin-data", body: Record<string, unknown>) => {
      const { data, error } = await supabase.functions.invoke(fn, { body });
      if (error) {
        const message = (data as { error?: string } | null)?.error || error.message;
        throw new Error(message || "Request failed");
      }
      if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
      return data as Record<string, unknown>;
    },
    []
  );

  const callAdminFn = (body: Record<string, unknown>) => invokeFn("admin-products", body);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: productRows }, adminData] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .order("display_order", { ascending: true })
          .order("created_at", { ascending: true }),
        invokeFn("admin-data", { action: "list" }),
      ]);
      setProducts((productRows as ProductRow[]) || []);
      setOrders(((adminData.orders as Order[]) || []));
      setMessages(((adminData.messages as ContactMessage[]) || []));
    } catch (err) {
      toast.error((err as Error).message || "Failed to load data.");
    }
    setLoading(false);
  }, [invokeFn]);

  useEffect(() => {
    if (isAdmin) fetchData();
  }, [isAdmin, fetchData]);

  const updateOrderStatus = async (id: string, status: string) => {
    const previous = orders;
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, order_status: status } : o)));
    try {
      await invokeFn("admin-data", { action: "update-order-status", id, status });
      toast.success(`Order marked ${status}`);
    } catch (err) {
      setOrders(previous);
      toast.error((err as Error).message);
    }
  };

  const markMessageRead = async (id: string, read: boolean) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, read } : m)));
    try {
      await invokeFn("admin-data", { action: "mark-message", id, read });
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, read: !read } : m)));
      toast.error((err as Error).message);
    }
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(",")[1] || "");
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleImageUpload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5MB");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("File must be an image");
      return;
    }
    setUploading(true);
    try {
      const base64 = await fileToBase64(file);
      const data = await callAdminFn({
        action: "upload",
        image: { base64, filename: file.name, contentType: file.type || "image/jpeg" },
      });
      setEditing((p) => (p ? { ...p, image_url: String(data.url) } : p));
      toast.success("Image uploaded");
    } catch (err) {
      toast.error((err as Error).message);
    }
    setUploading(false);
  };

  const validateProduct = (p: ProductRow): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (!p.id.trim()) errs.id = "ID is required";
    else if (!/^[a-z0-9-]+$/i.test(p.id)) errs.id = "Use letters, numbers, and dashes only";
    if (!p.name.trim()) errs.name = "Name is required";
    else if (p.name.length > 120) errs.name = "Name too long";
    if (!p.image_url.trim()) errs.image_url = "Image is required";
    if (!Number.isFinite(p.price) || p.price <= 0) errs.price = "Price must be positive";
    if (!Number.isInteger(p.stock) || p.stock < 0) errs.stock = "Stock must be 0 or more";
    if (!p.sizes.length) errs.sizes = "Add at least one size";
    if (p.description.length > 2000) errs.description = "Description too long";
    return errs;
  };

  const handleSaveProduct = async () => {
    if (!editing) return;
    const errs = validateProduct(editing);
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error("Please fix the highlighted fields.");
      return;
    }
    setSaving(true);
    try {
      const isNew = !products.some((p) => p.id === editing.id);
      const payload = {
        id: editing.id,
        name: editing.name,
        price: Number(editing.price) || 0,
        category: editing.category,
        thrift_category: editing.thrift_category || null,
        tag: editing.tag || null,
        source_tag: editing.source_tag || null,
        sizes: editing.sizes,
        image_url: editing.image_url,
        image_alt: editing.image_alt || null,
        description: editing.description,
        published: editing.published,
        stock: editing.stock,
      };
      if (isNew) {
        const nextOrder = ((products[products.length - 1]?.display_order) || 0) + 10;
        await callAdminFn({ action: "create", product: { ...payload, display_order: nextOrder } });
        toast.success("Product created");
      } else {
        const { id, ...rest } = payload;
        await callAdminFn({ action: "update", id, product: rest });
        toast.success("Product updated");
      }
      setEditing(null);
      setErrors({});
      fetchData();
    } catch (err) {
      toast.error((err as Error).message);
    }
    setSaving(false);
  };

  const togglePublish = async (p: ProductRow) => {
    try {
      await callAdminFn({ action: "update", id: p.id, product: { published: !p.published } });
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, published: !p.published } : x)));
      toast.success(!p.published ? "Published" : "Moved to drafts");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const onDragStart = (id: string) => setDragId(id);
  const onDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    if (id !== dragOverId) setDragOverId(id);
  };
  const onDrop = async (targetId: string) => {
    const sourceId = dragId;
    setDragId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const fromIdx = products.findIndex((p) => p.id === sourceId);
    const toIdx = products.findIndex((p) => p.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const reordered = [...products];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    setProducts(reordered);
    try {
      await callAdminFn({ action: "reorder", order: reordered.map((p) => p.id) });
      toast.success("Order updated");
    } catch (err) {
      toast.error((err as Error).message);
      fetchData();
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm("Delete this product? This cannot be undone.")) return;
    try {
      await callAdminFn({ action: "delete", id });
      toast.success("Deleted");
      setProducts((p) => p.filter((x) => x.id !== id));
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  if (!session) {
    return (
      <div className="pt-24 md:pt-28 section-padding pb-20 min-h-screen flex items-center justify-center">
        <form onSubmit={handleLogin} className="w-full max-w-sm space-y-4">
          <h1 className="font-display text-3xl tracking-display text-center mb-2">
            {mode === "signup" ? "Create Staff Account" : "Staff Sign In"}
          </h1>
          <p className="text-xs text-muted-foreground text-center mb-4">
            Only approved staff accounts can access the dashboard.
          </p>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="username"
            className="w-full bg-card text-foreground text-sm py-3 px-4 rounded-lg border border-border focus:outline-none focus:border-foreground/30 transition-colors"
            autoFocus
            required
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className="w-full bg-card text-foreground text-sm py-3 px-4 rounded-lg border border-border focus:outline-none focus:border-foreground/30 transition-colors"
            required
          />
          <button
            type="submit"
            disabled={signingIn}
            className="w-full btn-neumorph-dark text-primary-foreground text-sm uppercase tracking-wide-caps font-medium py-3 rounded-lg disabled:opacity-50"
          >
            {signingIn ? "Please wait…" : mode === "signup" ? "Create Account" : "Sign In"}
          </button>
          <button
            type="button"
            onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
            className="w-full text-xs text-muted-foreground hover:text-foreground underline"
          >
            {mode === "signup" ? "I already have an account" : "First time? Create a staff account"}
          </button>
        </form>
      </div>
    );
  }

  if (isAdmin === null) {
    return (
      <div className="pt-32 min-h-screen flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-foreground border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="pt-24 md:pt-28 section-padding pb-20 min-h-screen flex flex-col items-center justify-center gap-4 text-center">
        <h1 className="font-display text-3xl tracking-display">No Dashboard Access</h1>
        <p className="text-sm text-muted-foreground max-w-sm">
          This account isn’t approved for the dashboard. Sign in with an admin account.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={claimAdmin}
            disabled={claiming}
            className="btn-neumorph-dark text-primary-foreground text-xs uppercase tracking-wide-caps px-5 py-2.5 rounded-lg disabled:opacity-50"
          >
            {claiming ? "Checking…" : "Claim admin (first-time setup)"}
          </button>
          <button onClick={handleLogout} className="btn-neumorph text-xs uppercase tracking-wide-caps px-5 py-2.5 rounded-lg">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const tabs = [
    { id: "products" as const, label: "Products", icon: <Package className="w-4 h-4" />, count: products.length },
    { id: "orders" as const, label: "Orders", icon: <ShoppingCart className="w-4 h-4" />, count: orders.length },
    { id: "messages" as const, label: "Messages", icon: <Mail className="w-4 h-4" />, count: messages.length },
  ];

  return (
    <div className="pt-24 md:pt-28 section-padding pb-20 md:pb-32 min-h-screen">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <h1 className="font-display text-3xl md:text-4xl tracking-display">Dashboard</h1>
        <div className="flex items-center gap-2">
          {activeTab === "products" && (
            <button
              onClick={() => setEditing({ ...emptyProduct, id: `prod-${Date.now()}` })}
              className="inline-flex items-center gap-2 btn-neumorph-dark text-primary-foreground text-xs uppercase tracking-wide-caps px-4 py-2.5 rounded-lg"
            >
              <Plus className="w-4 h-4" /> New Product
            </button>
          )}
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-2 btn-neumorph text-xs uppercase tracking-wide-caps px-4 py-2.5 rounded-lg"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 flex-wrap">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 text-xs uppercase tracking-wide-caps px-4 py-2.5 rounded-lg transition-all ${
              activeTab === tab.id
                ? "btn-neumorph-dark text-primary-foreground"
                : "btn-neumorph text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.icon} {tab.label}
            {tab.count > 0 && (
              <span className="ml-1 bg-accent/50 text-foreground text-[10px] px-1.5 py-0.5 rounded-full">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-foreground border-t-transparent rounded-full animate-spin" />
        </div>
      ) : activeTab === "products" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {products.length === 0 ? (
            <p className="text-muted-foreground text-sm py-12 text-center col-span-full">No products yet.</p>
          ) : (
            products.map((p) => (
              <div
                key={p.id}
                draggable
                onDragStart={() => onDragStart(p.id)}
                onDragOver={(e) => onDragOver(e, p.id)}
                onDragLeave={() => setDragOverId((cur) => (cur === p.id ? null : cur))}
                onDrop={() => onDrop(p.id)}
                onDragEnd={() => { setDragId(null); setDragOverId(null); }}
                className={`btn-neumorph p-3 rounded-xl cursor-default transition-all ${
                  dragOverId === p.id ? "ring-2 ring-foreground/40 scale-[1.01]" : ""
                } ${dragId === p.id ? "opacity-50" : ""} ${!p.published ? "opacity-70" : ""}`}
              >
                <div className="flex items-start gap-2 mb-2">
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing"
                    aria-label="Drag to reorder"
                  >
                    <GripVertical className="w-4 h-4" />
                  </button>
                  <div className="flex-1 flex flex-wrap gap-1.5 justify-end">
                    {!p.published && (
                      <span className="text-[10px] uppercase tracking-wide-caps bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 px-2 py-0.5 rounded-full">Draft</span>
                    )}
                    {p.stock === 0 ? (
                      <span className="text-[10px] uppercase tracking-wide-caps bg-destructive/15 text-destructive px-2 py-0.5 rounded-full">Out of stock</span>
                    ) : p.stock <= 3 ? (
                      <span className="text-[10px] uppercase tracking-wide-caps bg-orange-500/15 text-orange-600 px-2 py-0.5 rounded-full">Low: {p.stock}</span>
                    ) : (
                      <span className="text-[10px] uppercase tracking-wide-caps bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{p.stock} in stock</span>
                    )}
                  </div>
                </div>
                <div className="aspect-square w-full overflow-hidden rounded-lg bg-muted mb-3">
                  <img src={p.image_url} alt={p.image_alt || p.name} className="w-full h-full object-cover" draggable={false} />
                </div>
                <p className="font-medium text-sm truncate">{p.name}</p>
                <p className="text-xs text-muted-foreground mb-3">KSh {p.price.toLocaleString()} · {p.category}</p>
                <div className="flex gap-2">
                  <button onClick={() => togglePublish(p)} className="inline-flex items-center justify-center text-xs btn-neumorph px-3 py-2 rounded-md" aria-label={p.published ? "Unpublish" : "Publish"} title={p.published ? "Unpublish" : "Publish"}>
                    {p.published ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                  <button onClick={() => { setErrors({}); setEditing(p); }} className="flex-1 inline-flex items-center justify-center gap-1 text-xs btn-neumorph px-3 py-2 rounded-md">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button onClick={() => handleDeleteProduct(p.id)} className="inline-flex items-center justify-center text-xs btn-neumorph px-3 py-2 rounded-md text-destructive" aria-label="Delete product">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeTab === "orders" ? (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <p className="text-muted-foreground text-sm py-12 text-center">No orders yet.</p>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="btn-neumorph p-4 rounded-xl cursor-default">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-sm">{order.order_number}</p>
                    <p className="text-xs text-muted-foreground">{order.customer_name} · {order.customer_email}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`text-xs px-2 py-1 rounded-full ${
                      order.payment_status === "confirmed"
                        ? "bg-green-500/10 text-green-600"
                        : order.payment_status === "failed"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-yellow-500/10 text-yellow-600"
                    }`}>
                      {order.payment_status}
                    </span>
                    <select
                      value={order.order_status}
                      onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                      className="text-xs bg-card border border-border rounded-md px-2 py-1 focus:outline-none focus:border-foreground/40 capitalize"
                      aria-label={`Status for order ${order.order_number}`}
                    >
                      {ORDER_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <span className="text-xs text-muted-foreground">
                      KSh {order.total.toLocaleString()}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(order.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {messages.length === 0 ? (
            <p className="text-muted-foreground text-sm py-12 text-center">No messages yet.</p>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={`btn-neumorph p-4 rounded-xl cursor-default ${!msg.read ? "border-l-2 border-l-accent" : "opacity-70"}`}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">{msg.name}</p>
                    <p className="text-xs text-muted-foreground mb-1">{msg.email}</p>
                    <p className="text-sm text-muted-foreground line-clamp-2">{msg.message}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(msg.created_at).toLocaleDateString()}
                  </span>
                  <button
                    onClick={() => markMessageRead(msg.id, !msg.read)}
                    className="text-xs btn-neumorph px-3 py-1.5 rounded-md whitespace-nowrap"
                  >
                    {msg.read ? "Mark unread" : "Mark read"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 bg-foreground/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto" onClick={() => !saving && setEditing(null)}>
          <div className="bg-background w-full max-w-2xl rounded-xl p-6 md:p-8 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-2xl tracking-display">
                {products.some((p) => p.id === editing.id) ? "Edit Product" : "New Product"}
              </h2>
              <button onClick={() => setEditing(null)} className="text-muted-foreground hover:text-foreground" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">ID</span>
                  <input value={editing.id} onChange={(e) => setEditing({ ...editing, id: e.target.value })} className={`w-full mt-1 bg-card border rounded-md px-3 py-2 focus:outline-none ${errors.id ? "border-destructive" : "border-border focus:border-foreground/40"}`} />
                  {errors.id && <p className="text-xs text-destructive mt-1">{errors.id}</p>}
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Name</span>
                  <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={`w-full mt-1 bg-card border rounded-md px-3 py-2 focus:outline-none ${errors.name ? "border-destructive" : "border-border focus:border-foreground/40"}`} />
                  {errors.name && <p className="text-xs text-destructive mt-1">{errors.name}</p>}
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Price (KSh)</span>
                  <input type="number" min={0} value={editing.price} onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })} className={`w-full mt-1 bg-card border rounded-md px-3 py-2 focus:outline-none ${errors.price ? "border-destructive" : "border-border focus:border-foreground/40"}`} />
                  {errors.price && <p className="text-xs text-destructive mt-1">{errors.price}</p>}
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Stock</span>
                  <input type="number" min={0} step={1} value={editing.stock} onChange={(e) => setEditing({ ...editing, stock: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} className={`w-full mt-1 bg-card border rounded-md px-3 py-2 focus:outline-none ${errors.stock ? "border-destructive" : "border-border focus:border-foreground/40"}`} />
                  {errors.stock && <p className="text-xs text-destructive mt-1">{errors.stock}</p>}
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Category</span>
                  <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} className="w-full mt-1 bg-card border border-border rounded-md px-3 py-2 focus:outline-none focus:border-foreground/40">
                    <option value="men">Men</option>
                    <option value="women">Women</option>
                    <option value="unisex">Unisex</option>
                    <option value="thrift">Thrift</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between bg-card/60 border border-border rounded-md px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">{editing.published ? "Published" : "Draft"}</p>
                  <p className="text-xs text-muted-foreground">{editing.published ? "Visible on the storefront" : "Hidden from shoppers"}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editing.published}
                  onClick={() => setEditing({ ...editing, published: !editing.published })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${editing.published ? "bg-foreground" : "bg-muted"}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-background transition-transform ${editing.published ? "translate-x-5" : "translate-x-0.5"}`} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Tag</span>
                  <select value={editing.tag || ""} onChange={(e) => setEditing({ ...editing, tag: e.target.value || null })} className="w-full mt-1 bg-card border border-border rounded-md px-3 py-2 focus:outline-none focus:border-foreground/40">
                    <option value="">None</option>
                    <option value="new">New</option>
                    <option value="bestseller">Bestseller</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Source</span>
                  <select value={editing.source_tag || ""} onChange={(e) => setEditing({ ...editing, source_tag: e.target.value || null })} className="w-full mt-1 bg-card border border-border rounded-md px-3 py-2 focus:outline-none focus:border-foreground/40">
                    <option value="brand-new">Brand New</option>
                    <option value="thrifted">Thrifted</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Thrift Cat.</span>
                  <select value={editing.thrift_category || ""} onChange={(e) => setEditing({ ...editing, thrift_category: e.target.value || null })} className="w-full mt-1 bg-card border border-border rounded-md px-3 py-2 focus:outline-none focus:border-foreground/40">
                    <option value="">None</option>
                    <option value="caps">Caps</option>
                    <option value="shirts">Shirts</option>
                    <option value="bags">Bags</option>
                    <option value="headgear">Headgear</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Sizes (comma separated)</span>
                <input
                  value={editing.sizes.join(", ")}
                  onChange={(e) => setEditing({ ...editing, sizes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                  className={`w-full mt-1 bg-card border rounded-md px-3 py-2 focus:outline-none ${errors.sizes ? "border-destructive" : "border-border focus:border-foreground/40"}`}
                  placeholder="S, M, L, XL"
                />
                {errors.sizes && <p className="text-xs text-destructive mt-1">{errors.sizes}</p>}
              </label>

              <label className="block">
                <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Description</span>
                <textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} rows={3} className={`w-full mt-1 bg-card border rounded-md px-3 py-2 focus:outline-none ${errors.description ? "border-destructive" : "border-border focus:border-foreground/40"}`} />
                <p className="text-[10px] text-muted-foreground mt-1">{editing.description.length}/2000</p>
                {errors.description && <p className="text-xs text-destructive mt-1">{errors.description}</p>}
              </label>

              <div>
                <span className="text-xs text-muted-foreground uppercase tracking-wide-caps">Image</span>
                <div
                  onDragOver={(e) => { e.preventDefault(); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleImageUpload(file);
                  }}
                  className={`mt-1 flex items-center gap-4 p-3 rounded-md border-2 border-dashed ${errors.image_url ? "border-destructive" : "border-border"} bg-card/40`}
                >
                  {editing.image_url ? (
                    <div className="relative">
                      <img src={editing.image_url} alt="Preview" className="w-32 h-32 object-cover rounded-md border border-border" />
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, image_url: "" })}
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-destructive shadow-sm"
                        aria-label="Remove image"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-32 h-32 rounded-md bg-muted flex items-center justify-center text-muted-foreground">
                      <Upload className="w-6 h-6" />
                    </div>
                  )}
                  <div className="flex-1 text-xs text-muted-foreground">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-foreground underline">
                      <Upload className="w-3 h-3" />
                      {uploading ? "Uploading..." : editing.image_url ? "Replace image" : "Choose file"}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploading}
                        onChange={(e) => e.target.files?.[0] && handleImageUpload(e.target.files[0])}
                        className="hidden"
                      />
                    </label>
                    <p className="mt-1">or drag &amp; drop here. PNG/JPG up to 5MB.</p>
                  </div>
                </div>
                <input
                  value={editing.image_url}
                  onChange={(e) => setEditing({ ...editing, image_url: e.target.value })}
                  placeholder="Or paste image URL"
                  className="w-full mt-2 bg-card border border-border rounded-md px-3 py-2 focus:outline-none focus:border-foreground/40 text-xs"
                />
                {errors.image_url && <p className="text-xs text-destructive mt-1">{errors.image_url}</p>}
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button onClick={() => { setEditing(null); setErrors({}); }} disabled={saving} className="text-xs uppercase tracking-wide-caps btn-neumorph px-5 py-2.5 rounded-lg">
                  Cancel
                </button>
                <button onClick={handleSaveProduct} disabled={saving || uploading} className="text-xs uppercase tracking-wide-caps btn-neumorph-dark text-primary-foreground px-5 py-2.5 rounded-lg disabled:opacity-50">
                  {saving ? "Saving..." : editing.published ? "Save & Publish" : "Save Draft"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
