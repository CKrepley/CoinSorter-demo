import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";

import type { RouterOutputs } from "@coinsorter/api";

import { getLastChoice, setLastChoice } from "~/lib/last-choice";
import { readActiveTabProduct } from "~/lib/prefill";
import { getClient, NotLoggedInError } from "~/lib/trpc";
import { ImageModal } from "./image-modal";

type Group = RouterOutputs["fundExchange"]["groups"]["list"][number];
type Category = RouterOutputs["fundExchange"]["categories"]["list"][number];

type PrefillField = "name" | "price" | "imageUrl" | "productUrl";

const NEW = "__new__";
const NO_GROUP = "";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; groups: Group[]; categories: Category[] }
  | { kind: "error"; message: string; loginUrl?: string };

function describeError(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

function autoBadge(isAuto: true | undefined) {
  return isAuto ? <span className="auto">auto-filled</span> : null;
}

export function App() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  const [groupId, setGroupId] = useState(NO_GROUP);
  const [newGroup, setNewGroup] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [productUrl, setProductUrl] = useState("");
  const [notes, setNotes] = useState("");

  // Fields filled from the page that the user hasn't edited since — flagged in the UI.
  const [auto, setAuto] = useState<Partial<Record<PrefillField, true>>>({});

  const [imageModalOpen, setImageModalOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  useEffect(() => {
    void (async () => {
      try {
        const client = await getClient();
        const [groups, categories, last] = await Promise.all([
          client.fundExchange.groups.list.query(),
          client.fundExchange.categories.list.query(),
          getLastChoice(),
        ]);
        setLoad({ kind: "ready", groups, categories });
        const lastCategory = categories.find((c) => c.id === last?.categoryId);
        if (lastCategory) {
          setGroupId(lastCategory.groupId ?? NO_GROUP);
          setCategoryId(lastCategory.id);
        }
      } catch (err) {
        setLoad(
          err instanceof NotLoggedInError
            ? {
                kind: "error",
                message: err.message,
                loginUrl: `${err.siteUrl}/login`,
              }
            : {
                kind: "error",
                message: describeError(err, "Couldn't reach CoinSorter."),
              },
        );
      }
    })();
  }, []);

  useEffect(() => {
    void readActiveTabProduct().then((product) => {
      if (!product) return;
      const filled: Partial<Record<PrefillField, true>> = {};
      // Functional updates so a field the user already typed into is never overwritten.
      const { name: foundName, price: foundPrice, imageUrl: foundImage } = product;
      if (foundName) {
        setName((cur) => cur || foundName);
        filled.name = true;
      }
      if (foundPrice) {
        setPrice((cur) => cur || foundPrice);
        filled.price = true;
      }
      if (foundImage) {
        setImageUrl((cur) => cur || foundImage);
        filled.imageUrl = true;
      }
      setProductUrl((cur) => cur || product.productUrl);
      filled.productUrl = true;
      setAuto(filled);
    });
  }, []);

  /** Wraps a field setter so an edit clears that field's "auto-filled" flag. */
  function edit(field: PrefillField, set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setAuto((cur) => {
        if (!cur[field]) return cur;
        const { [field]: _removed, ...rest } = cur;
        return rest;
      });
    };
  }

  // Categories under the chosen group (or the ungrouped ones when no group is picked).
  const visibleCategories = useMemo(() => {
    if (load.kind !== "ready" || groupId === NEW) return [];
    return load.categories.filter((c) => (c.groupId ?? NO_GROUP) === groupId);
  }, [load, groupId]);

  const creatingGroup = groupId === NEW;
  const creatingCategory = creatingGroup || categoryId === NEW;

  const priceNumber = price.trim() === "" ? null : Number(price);
  const priceValid =
    priceNumber === null || (Number.isFinite(priceNumber) && priceNumber >= 0);
  const canSubmit =
    load.kind === "ready" &&
    !saving &&
    name.trim() !== "" &&
    priceValid &&
    (creatingGroup ? newGroup.trim() !== "" : true) &&
    (creatingCategory ? newCategory.trim() !== "" : categoryId !== "");

  function pickGroup(value: string) {
    setGroupId(value);
    setCategoryId(value === NEW ? NEW : "");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (load.kind !== "ready" || !canSubmit) return;
    setSaving(true);
    setMessage(null);
    try {
      const client = await getClient();

      let resolvedGroupId: string | null = groupId === NO_GROUP ? null : groupId;
      if (creatingGroup) {
        const group = await client.fundExchange.groups.create.mutate({
          name: newGroup.trim(),
        });
        if (!group) throw new Error("Couldn't create the group.");
        resolvedGroupId = group.id;
      }

      let resolvedCategoryId = categoryId;
      if (creatingCategory) {
        const category = await client.fundExchange.categories.create.mutate({
          name: newCategory.trim(),
          groupId: resolvedGroupId,
        });
        if (!category) throw new Error("Couldn't create the category.");
        resolvedCategoryId = category.id;
      }

      await client.fundExchange.items.create.mutate({
        categoryId: resolvedCategoryId,
        name: name.trim(),
        priceMilliunits:
          priceNumber === null ? undefined : Math.round(priceNumber * 1000),
        imageUrl: imageUrl.trim() || undefined,
        productUrl: productUrl.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      await setLastChoice({
        groupId: resolvedGroupId ?? NO_GROUP,
        categoryId: resolvedCategoryId,
      });
      setMessage({ ok: true, text: `Added "${name.trim()}".` });
      setName("");
      setPrice("");
      setImageUrl("");
      setProductUrl("");
      setNotes("");

      // A just-created group/category should be pickable straight away for the next add.
      const [groups, categories] = await Promise.all([
        client.fundExchange.groups.list.query(),
        client.fundExchange.categories.list.query(),
      ]);
      setLoad({ kind: "ready", groups, categories });
      setGroupId(resolvedGroupId ?? NO_GROUP);
      setCategoryId(resolvedCategoryId);
      setNewGroup("");
      setNewCategory("");
    } catch (err) {
      setMessage({ ok: false, text: describeError(err, "Couldn't add the item.") });
    } finally {
      setSaving(false);
    }
  }

  if (load.kind === "loading") {
    return (
      <main className="popup">
        <Header />
        <p className="msg">Loading…</p>
      </main>
    );
  }

  if (load.kind === "error") {
    return (
      <main className="popup">
        <Header />
        <div className="state">
          <p role="alert" className="msg error">
            {load.message}
          </p>
          {load.loginUrl && (
            <a href={load.loginUrl} target="_blank" rel="noreferrer">
              Open login page
            </a>
          )}
          <button
            type="button"
            className="btn secondary"
            onClick={() => void chrome.runtime.openOptionsPage()}
          >
            Check settings
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="popup">
      <Header />
      <form className="form" onSubmit={(e) => void submit(e)}>
        <section className="product">
          <button
            type="button"
            className="thumb"
            aria-label="Edit product image"
            onClick={() => setImageModalOpen(true)}
          >
            {imageUrl && (
              <img
                key={imageUrl}
                src={imageUrl}
                alt=""
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            )}
            <span className="thumb-label">
              {imageUrl ? "Change image" : "Add image"}
            </span>
            {auto.imageUrl && <span className="auto thumb-badge">auto</span>}
          </button>
          <div className="product-fields">
            <div className="field">
              <label htmlFor="name">Name{autoBadge(auto.name)}</label>
              <input
                id="name"
                value={name}
                onChange={(e) => edit("name", setName)(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="price">Price (USD){autoBadge(auto.price)}</label>
              <input
                id="price"
                inputMode="decimal"
                placeholder="0.00"
                value={price}
                onChange={(e) => edit("price", setPrice)(e.target.value)}
                aria-invalid={!priceValid}
              />
            </div>
          </div>
        </section>

        <div className="field">
          <label htmlFor="product-url">
            Product URL{autoBadge(auto.productUrl)}
          </label>
          <input
            id="product-url"
            type="url"
            placeholder="https://…"
            value={productUrl}
            onChange={(e) => edit("productUrl", setProductUrl)(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="notes">Notes</label>
          <textarea
            id="notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="row">
          <div className="stack">
            <div className="field">
              <label htmlFor="group">Group</label>
              <select
                id="group"
                value={groupId}
                onChange={(e) => pickGroup(e.target.value)}
              >
                <option value={NO_GROUP}>(No group)</option>
                {load.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value={NEW}>+ New group…</option>
              </select>
            </div>
            {creatingGroup && (
              <input
                id="new-group"
                aria-label="New group name"
                placeholder="New group name"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
              />
            )}
          </div>

          <div className="stack">
            <div className="field">
              <label htmlFor="category">Category</label>
              <select
                id="category"
                value={categoryId}
                disabled={creatingGroup}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {!creatingGroup && <option value="">Choose…</option>}
                {visibleCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value={NEW}>+ New category…</option>
              </select>
            </div>
            {creatingCategory && (
              <input
                id="new-category"
                aria-label="New category name"
                placeholder="New category name"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              />
            )}
          </div>
        </div>

        <button type="submit" className="btn" disabled={!canSubmit}>
          {saving ? "Adding…" : "Add item"}
        </button>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={`msg ${message.ok ? "ok" : "error"}`}
          >
            {message.text}
          </p>
        )}
      </form>
      {imageModalOpen && (
        <ImageModal
          initialUrl={imageUrl}
          autoFilled={!!auto.imageUrl}
          onClose={() => setImageModalOpen(false)}
          onSave={(url) => {
            edit("imageUrl", setImageUrl)(url);
            setImageModalOpen(false);
          }}
        />
      )}
    </main>
  );
}

function Header() {
  return (
    <header className="bar">
      <span className="logo" aria-hidden="true">
        C
      </span>
      <h1>Add to CoinSorter</h1>
      <button
        type="button"
        className="icon-btn"
        aria-label="Settings"
        title="Settings"
        onClick={() => void chrome.runtime.openOptionsPage()}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 7h-9" />
          <path d="M14 17H5" />
          <circle cx="17" cy="17" r="3" />
          <circle cx="7" cy="7" r="3" />
        </svg>
      </button>
    </header>
  );
}
