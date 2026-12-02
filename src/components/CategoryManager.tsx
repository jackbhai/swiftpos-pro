/**
 * Category Manager — dukaan-daar ka poora control apni category list par.
 * Nayi banao, naam badlo (products apne aap saath badlenge), hatao
 * (products dusri category / General me salamat jayenge — gayab kabhi nahi).
 * List sirf current system ki hai; dusre system ki list alag rehti hai.
 */
import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react';
import { Modal, Input, Select } from '@/components/ui';
import { useCatalog } from '@/hooks/useCatalog';
import { useShop } from '@/store/settings';
import { useT, tf } from '@/lib/i18n';
import { toast } from '@/store/ui';
import { logActivity } from '@/db/db';
import {
  useManagedCategories, addToList, renameInList, removeFromList, categoryExists,
  applyCategoryRename, applyCategoryMove, CATEGORY_FALLBACK,
} from '@/lib/categoryCatalog';

export default function CategoryManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { system, terms } = useShop();
  const tt = useT();
  const { list, save } = useManagedCategories();
  const { products } = useCatalog();
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState<string>(CATEGORY_FALLBACK);
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    (products as any[]).forEach((p) => {
      const k = (p.category ?? '').trim().toLowerCase();
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    });
    return m;
  }, [products]);
  const countOf = (c: string) => counts.get(c.trim().toLowerCase()) ?? 0;

  const add = () => {
    const n = newName.trim();
    if (!n) return toast(tt('Enter a category name'), 'err');
    if (categoryExists(list, n)) return toast(tf('{name} is already in the list', { name: `'${n}'` }), 'err');
    save(addToList(list, n));
    setNewName('');
    toast(tf('✓ Category added — {name}', { name: n }));
  };

  const commitRename = async (oldName: string) => {
    const n = draft.trim();
    if (!n) return toast(tt('Name cannot be empty'), 'err');
    if (n.toLowerCase() === oldName.toLowerCase()) { setRenaming(null); return; }
    if (categoryExists(list, n)) return toast(tf('{name} is already in the list', { name: `'${n}'` }), 'err');
    setBusy(true);
    try {
      const moved = await applyCategoryRename(oldName, n);
      save(renameInList(list, oldName, n));
      await logActivity('category', `Category renamed ${oldName} → ${n} (${moved} products)`);
      toast(tf("✓ '{old}' is now '{name}' — {count} {products} moved along", { old: oldName, name: n, count: moved, products: terms.products.toLowerCase() }));
      setRenaming(null);
    } finally { setBusy(false); }
  };

  const commitDelete = async (name: string) => {
    setBusy(true);
    try {
      const target = moveTo.trim() || CATEGORY_FALLBACK;
      const moved = await applyCategoryMove(name, target);
      save(removeFromList(list, name));
      await logActivity('category', `Category deleted ${name} → products moved to ${target} (${moved})`);
      toast(tf("✓ '{name}' removed — {count} {products} are safe in '{target}'", { name, count: moved, products: terms.products.toLowerCase(), target }));
      setDeleting(null);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={tf('Categories — {shop}', { shop: system.short })}
      footer={<button className="btn-primary w-full" onClick={onClose}>{tt('Done')}</button>}>
      <p className="mb-3 text-[11px] text-ink3">
        {tf('This list is only for the {shop} shop — another shop keeps its own list. When you rename a category, all its {products} move to the new name automatically.', { shop: system.short, products: terms.products.toLowerCase() })}
      </p>

      {/* Nayi category */}
      <div className="mb-3 flex gap-2">
        <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={tt('New category — e.g. Gift Pack')}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" className="btn-primary shrink-0 px-3" onClick={add}><Plus size={15} /> {tt('Add')}</button>
      </div>

      <div className="space-y-1.5">
        {list.map((c) => (
          <div key={c} className="rounded-xl border border-line px-3 py-2">
            {renaming === c ? (
              <div className="flex items-center gap-2">
                <Input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} className="flex-1"
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitRename(c); } }} />
                <button type="button" className="btn-primary px-2.5 py-1.5" disabled={busy} onClick={() => commitRename(c)}><Check size={14} /></button>
                <button type="button" className="btn-ghost px-2.5 py-1.5" onClick={() => setRenaming(null)}><X size={14} /></button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{c}</span>
                <span className="shrink-0 rounded-full bg-surface2 px-2 py-0.5 font-mono text-[10px] text-ink3">{countOf(c)} {terms.products.toLowerCase()}</span>
                <button type="button" className="rounded-lg p-1.5 text-ink3 hover:text-brand" title={tt('Rename')}
                  onClick={() => { setRenaming(c); setDraft(c); setDeleting(null); }}><Pencil size={14} /></button>
                <button type="button" className="rounded-lg p-1.5 text-ink3 hover:text-bad" title={tt('Delete category')}
                  onClick={() => { setDeleting(deleting === c ? null : c); setMoveTo(CATEGORY_FALLBACK); setRenaming(null); }}><Trash2 size={14} /></button>
              </div>
            )}
            {deleting === c && renaming !== c && (
              <div className="mt-2 rounded-lg border border-bad/30 bg-bad/5 p-2.5 text-[11px] text-ink2">
                <p>{tf("Delete '{name}'? Its {count} {products} will not disappear — choose where they go:", { name: c, count: countOf(c), products: terms.products.toLowerCase() })}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Select className="h-8 flex-1 text-xs" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                    <option value={CATEGORY_FALLBACK}>{tf('{name} (no category)', { name: CATEGORY_FALLBACK })}</option>
                    {list.filter((x) => x !== c).map((x) => <option key={x} value={x}>{x}</option>)}
                  </Select>
                  <button type="button" className="btn-danger px-3 py-1.5 text-xs" disabled={busy} onClick={() => commitDelete(c)}>{tt('Confirm delete')}</button>
                  <button type="button" className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setDeleting(null)}>{tt('Cancel')}</button>
                </div>
              </div>
            )}
          </div>
        ))}
        {list.length === 0 && <p className="py-4 text-center text-xs text-ink3">{tt('No categories yet — create the first one above.')}</p>}
      </div>

      <p className="mt-3 text-[11px] text-ink3">
        {tf('Note: {products} that came from import/seed keep their own category, even if it is not in this list — the list is only for choosing and managing.', { products: terms.products.toLowerCase() })}
      </p>
    </Modal>
  );
}
