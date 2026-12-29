"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Category } from "@/lib/types";
import toast from "react-hot-toast";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import Button from "@/components/ui/Button";

interface CategoryManagerProps {
  brandId: string;
  categories: Category[];
  counts: Map<string, number>;
  onChange: (categories: Category[]) => void;
}

export default function CategoryManager({ brandId, categories, counts, onChange }: CategoryManagerProps) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});

  async function add() {
    const name = draft.trim().slice(0, 40);
    if (!name) return;
    if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      toast.error("You already have that category");
      return;
    }
    setBusy(true);
    const { data, error } = await createClient()
      .from("categories")
      .insert({ brand_id: brandId, name, sort_order: categories.length })
      .select()
      .single();
    setBusy(false);
    if (error || !data) {
      toast.error("Couldn't add category");
      return;
    }
    onChange([...categories, data as Category]);
    setDraft("");
  }

  async function save(id: string, patch: Partial<Category>) {
    const { error } = await createClient().from("categories").update(patch).eq("id", id).eq("brand_id", brandId);
    if (error) {
      toast.error("Couldn't save");
      return false;
    }
    onChange(categories.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    return true;
  }

  async function rename(category: Category) {
    const name = (names[category.id] ?? category.name).trim().slice(0, 40);
    if (!name || name === category.name) {
      setNames((prev) => ({ ...prev, [category.id]: category.name }));
      return;
    }
    if (await save(category.id, { name })) toast.success("Renamed");
  }

  async function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    const renumbered = next.map((c, i) => ({ ...c, sort_order: i }));
    onChange(renumbered);
    const supabase = createClient();
    const results = await Promise.all(
      renumbered
        .filter((c, i) => categories[i]?.id !== c.id)
        .map((c) => supabase.from("categories").update({ sort_order: c.sort_order }).eq("id", c.id).eq("brand_id", brandId))
    );
    if (results.some((r) => r.error)) toast.error("Couldn't save the new order");
  }

  async function remove(category: Category) {
    const n = counts.get(category.id) ?? 0;
    if (!confirm(`Delete "${category.name}"?${n ? ` Its ${n} product${n === 1 ? "" : "s"} will stay in your store without a category.` : ""}`)) return;
    const { error } = await createClient().from("categories").delete().eq("id", category.id).eq("brand_id", brandId);
    if (error) {
      toast.error("Couldn't delete");
      return;
    }
    onChange(categories.filter((c) => c.id !== category.id));
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Categories become tabs on your store, in this order. Hidden categories keep their products visible under &ldquo;More&rdquo;.
      </p>
      <div className="space-y-2">
        {categories.length === 0 && <p className="text-sm text-muted text-center py-6">No categories yet.</p>}
        {categories.map((category, i) => (
          <div key={category.id} className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
            <div className="flex flex-col">
              <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="text-muted hover:text-white disabled:opacity-20 cursor-pointer"><ArrowUp size={14} /></button>
              <button onClick={() => move(i, 1)} disabled={i === categories.length - 1} aria-label="Move down" className="text-muted hover:text-white disabled:opacity-20 cursor-pointer"><ArrowDown size={14} /></button>
            </div>
            <input
              value={names[category.id] ?? category.name}
              maxLength={40}
              onChange={(e) => setNames((prev) => ({ ...prev, [category.id]: e.target.value }))}
              onBlur={() => void rename(category)}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className={`flex-1 min-w-0 bg-transparent text-sm outline-none ${category.is_visible ? "text-foreground" : "text-muted line-through"}`}
              aria-label="Category name"
            />
            <span className="text-xs text-muted shrink-0">{counts.get(category.id) ?? 0}</span>
            <button
              onClick={() => void save(category.id, { is_visible: !category.is_visible })}
              title={category.is_visible ? "Hide tab" : "Show tab"}
              className="p-1.5 text-muted hover:text-white cursor-pointer"
            >
              {category.is_visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            <button onClick={() => void remove(category)} title="Delete" className="p-1.5 text-muted hover:text-danger cursor-pointer">
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={draft}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void add()}
          placeholder="New category, e.g. Shirts"
          className="flex-1 min-w-0 h-11 bg-surface border border-border rounded-xl px-3 text-sm text-foreground focus:outline-none focus:border-white/30"
        />
        <Button onClick={() => void add()} isLoading={busy} disabled={!draft.trim()}>
          <Plus size={16} /> Add
        </Button>
      </div>
    </div>
  );
}
