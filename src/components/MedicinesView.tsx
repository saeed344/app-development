import React, { useMemo, useState } from 'react';
import { Plus, Search, QrCode, Layers, Pencil, Trash2, Printer } from 'lucide-react';
import { formatDatePK, formatPKR, isBatchExpired } from '../utils/pharmacy';
import {
  apiRequest,
  BarcodeSvg,
  btnPrimary,
  btnSecondary,
  EmptyState,
  FieldLabel,
  inputCls,
  Modal,
  StatusText,
} from './shared';
import type { Category, Manufacturer, Medicine } from '../types/pharmacy';

interface MedicinesProps {
  medicines: Medicine[];
  categories: Category[];
  manufacturers: Manufacturer[];
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
  canEdit: boolean;
  isAdmin: boolean;
}

export const MedicinesView: React.FC<MedicinesProps> = ({
  medicines,
  categories,
  manufacturers,
  onRefresh,
  onToast,
  canEdit,
  isAdmin,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [barcodeMed, setBarcodeMed] = useState<Medicine | null>(null);
  const [batchesMed, setBatchesMed] = useState<Medicine | null>(null);
  const [barcodeFmt, setBarcodeFmt] = useState<'EAN13' | 'CODE128'>('EAN13');

  const [form, setForm] = useState({
    name: '',
    genericName: '',
    brandName: '',
    categoryId: '' as string,
    manufacturerId: '' as string,
    strength: '',
    dosageForm: 'Tablet',
    packSize: '1x10 Strips',
    unitOfMeasurement: 'Box',
    sellingUnit: 'Strip',
    unitsPerPack: '1',
    wholesalePrice: '0',
    barcode: '',
    minStockLevel: '15',
    rackLocation: '',
    prescriptionRequired: false,
    description: '',
    batchNumber: '',
    mfgDate: '2026-06-01',
    expiryDate: '2028-06-01',
    purchasePrice: '',
    retailPrice: '',
    quantityUnits: '0',
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      genericName: '',
      brandName: '',
      categoryId: categories[0]?.id ? String(categories[0].id) : '',
      manufacturerId: manufacturers[0]?.id ? String(manufacturers[0].id) : '',
      strength: '',
      dosageForm: 'Tablet',
      packSize: '1x10 Strips',
      unitOfMeasurement: 'Box',
      sellingUnit: 'Strip',
      unitsPerPack: '1',
      wholesalePrice: '0',
      barcode: '',
      minStockLevel: '15',
      rackLocation: '',
      prescriptionRequired: false,
      description: '',
      batchNumber: '',
      mfgDate: '2026-06-01',
      expiryDate: '2028-06-01',
      purchasePrice: '',
      retailPrice: '',
      quantityUnits: '0',
    });
    setShowAdd(true);
  };

  const openEdit = (m: Medicine) => {
    setEditing(m);
    setForm({
      name: m.name,
      genericName: m.genericName,
      brandName: m.brandName,
      categoryId: m.categoryId ? String(m.categoryId) : '',
      manufacturerId: m.manufacturerId ? String(m.manufacturerId) : '',
      strength: m.strength,
      dosageForm: m.dosageForm,
      packSize: m.packSize,
      unitOfMeasurement: m.unitOfMeasurement,
      sellingUnit: m.sellingUnit,
      unitsPerPack: String(m.unitsPerPack),
      wholesalePrice: m.wholesalePrice,
      barcode: m.barcode,
      minStockLevel: String(m.minStockLevel),
      rackLocation: m.rackLocation ?? '',
      prescriptionRequired: m.prescriptionRequired,
      description: m.description ?? '',
      batchNumber: '',
      mfgDate: '2026-06-01',
      expiryDate: '2028-06-01',
      purchasePrice: '',
      retailPrice: '',
      quantityUnits: '0',
    });
    setShowAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        genericName: form.genericName,
        brandName: form.brandName,
        categoryId: form.categoryId ? Number(form.categoryId) : null,
        manufacturerId: form.manufacturerId ? Number(form.manufacturerId) : null,
        strength: form.strength,
        dosageForm: form.dosageForm,
        packSize: form.packSize,
        unitOfMeasurement: form.unitOfMeasurement,
        sellingUnit: form.sellingUnit,
        unitsPerPack: Math.max(1, Number(form.unitsPerPack) || 1),
        wholesalePrice: Number(form.wholesalePrice) || 0,
        barcode: form.barcode.trim(),
        minStockLevel: Math.max(0, Number(form.minStockLevel) || 0),
        rackLocation: form.rackLocation,
        prescriptionRequired: form.prescriptionRequired,
        description: form.description,
      };
      if (!editing && form.batchNumber.trim() && Number(form.quantityUnits) > 0) {
        payload.initialBatch = {
          batchNumber: form.batchNumber.trim(),
          mfgDate: form.mfgDate,
          expiryDate: form.expiryDate,
          purchasePrice: Number(form.purchasePrice) || 0,
          retailPrice: Number(form.retailPrice) || 0,
          quantityUnits: Number(form.quantityUnits) || 0,
        };
      }
      if (editing) {
        await apiRequest(`/api/medicines/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast(`Updated ${form.name}`, 'success');
      } else {
        await apiRequest('/api/medicines', { method: 'POST', body: JSON.stringify(payload) });
        onToast(`Added ${form.name} to catalog`, 'success');
      }
      setShowAdd(false);
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save medicine', 'error');
    }
  };

  const handleDelete = async (m: Medicine) => {
    try {
      await apiRequest(`/api/medicines/${m.id}`, { method: 'DELETE' });
      onToast(`Deleted ${m.name}`, 'success');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cannot delete medicine linked to transactions.', 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => {
      if (catFilter !== 'all' && String(m.categoryId) !== catFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.brandName.toLowerCase().includes(q) ||
        m.barcode.toLowerCase().includes(q)
      );
    });
  }, [medicines, search, catFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#60776c] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, generic, brand, barcode…"
              className={`${inputCls} pl-9`}
            />
          </div>
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
        </div>
        {canEdit && (
          <button type="button" onClick={openCreate} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Add Medicine
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No medicines found"
          description="Try clearing your search filter or add a new medicine product to the catalog."
          actionLabel={canEdit ? 'Add Medicine' : undefined}
          onAction={canEdit ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                  <th className="py-3 px-4 font-medium">Medicine / Generic</th>
                  <th className="py-3 px-3 font-medium">Category · Form</th>
                  <th className="py-3 px-3 font-medium">Barcode</th>
                  <th className="py-3 px-3 font-medium">Rack</th>
                  <th className="py-3 px-3 font-medium text-right">Retail</th>
                  <th className="py-3 px-3 font-medium text-right">Valid Stock</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {filtered.map((m) => {
                  const vs = m.validStock ?? 0;
                  const tone = vs === 0 ? 'danger' : vs <= m.minStockLevel ? 'warn' : 'ok';
                  const statusLabel = vs === 0 ? 'Out of Stock' : vs <= m.minStockLevel ? 'Low Stock' : 'In Stock';
                  return (
                    <tr key={m.id} className="hover:bg-[#f9fcfa]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0f2a1f]">
                          {m.name}{' '}
                          {m.prescriptionRequired && <span className="text-[#b45309] text-[11px]">· Rx</span>}
                        </div>
                        <div className="text-[#4b6157]">{m.genericName} · {m.manufacturerName ?? '-'}</div>
                      </td>
                      <td className="py-3 px-3 text-[#4b6157]">
                        <div>{m.categoryName ?? '-'}</div>
                        <div>{m.dosageForm} · {m.packSize}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[#354c42]">{m.barcode}</td>
                      <td className="py-3 px-3 font-mono text-[#4b6157]">{m.rackLocation || '-'}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#0f2a1f]">
                        {formatPKR(m.retailPrice ?? 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className="font-semibold text-[#0f2a1f]">{vs}</span>{' '}
                        <span className="text-[#4b6157]">{m.sellingUnit}</span>
                        {(m.expiredStock ?? 0) > 0 && (
                          <div className="text-[11px] text-[#b91c1c]">{m.expiredStock} expired</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <StatusText label={statusLabel} tone={tone} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setBatchesMed(m)}
                            title="View batches"
                            aria-label={`View batches for ${m.name}`}
                            className="p-1.5 text-[#4b6157] hover:text-[#0d7a52] hover:bg-[#effaf4] rounded"
                          >
                            <Layers className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setBarcodeMed(m)}
                            title="Generate barcode"
                            aria-label={`Generate barcode for ${m.name}`}
                            className="p-1.5 text-[#4b6157] hover:text-[#0d7a52] hover:bg-[#effaf4] rounded"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              title="Edit medicine"
                              aria-label={`Edit ${m.name}`}
                              className="p-1.5 text-[#4b6157] hover:text-[#0d7a52] hover:bg-[#effaf4] rounded"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDelete(m)}
                              title="Delete medicine"
                              aria-label={`Delete ${m.name}`}
                              className="p-1.5 text-[#4b6157] hover:text-[#b91c1c] hover:bg-[#fef2f2] rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Medicine Modal */}
      {showAdd && (
        <Modal
          title={editing ? `Edit ${editing.name}` : 'Add New Medicine'}
          subtitle="Maintain generic name, dosage form, pack conversion, barcode, and Rx requirement"
          onClose={() => setShowAdd(false)}
          size="lg"
        >
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3.5">
              <FieldLabel label="Medicine Name" required>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g., Panadol 500mg" />
              </FieldLabel>
              <FieldLabel label="Generic Name" required>
                <input required value={form.genericName} onChange={(e) => setForm({ ...form, genericName: e.target.value })} className={inputCls} placeholder="e.g., Paracetamol" />
              </FieldLabel>
              <FieldLabel label="Brand Name">
                <input value={form.brandName} onChange={(e) => setForm({ ...form, brandName: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Strength">
                <input value={form.strength} onChange={(e) => setForm({ ...form, strength: e.target.value })} className={inputCls} placeholder="500 mg" />
              </FieldLabel>
              <FieldLabel label="Category">
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={inputCls}>
                  <option value="">Select category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </FieldLabel>
              <FieldLabel label="Manufacturer">
                <select value={form.manufacturerId} onChange={(e) => setForm({ ...form, manufacturerId: e.target.value })} className={inputCls}>
                  <option value="">Select manufacturer</option>
                  {manufacturers.map((mf) => <option key={mf.id} value={mf.id}>{mf.name}</option>)}
                </select>
              </FieldLabel>
              <FieldLabel label="Dosage Form">
                <select value={form.dosageForm} onChange={(e) => setForm({ ...form, dosageForm: e.target.value })} className={inputCls}>
                  {['Tablet', 'Capsule', 'Syrup', 'Injection', 'Cream', 'Drops', 'Inhaler', 'Sachet', 'Effervescent', 'Solution'].map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </FieldLabel>
              <FieldLabel label="Pack Size">
                <input value={form.packSize} onChange={(e) => setForm({ ...form, packSize: e.target.value })} className={inputCls} />
              </FieldLabel>
              <FieldLabel label="Selling Unit">
                <input value={form.sellingUnit} onChange={(e) => setForm({ ...form, sellingUnit: e.target.value })} className={inputCls} placeholder="Strip / Box / Bottle" />
              </FieldLabel>
              <FieldLabel label="Selling Units per Pack">
                <input type="number" min={1} value={form.unitsPerPack} onChange={(e) => setForm({ ...form, unitsPerPack: e.target.value })} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Barcode (blank = auto EAN-13)">
                <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Rack / Shelf Location">
                <input value={form.rackLocation} onChange={(e) => setForm({ ...form, rackLocation: e.target.value })} className={inputCls} placeholder="A-1" />
              </FieldLabel>
              <FieldLabel label="Minimum Stock Level">
                <input type="number" min={0} value={form.minStockLevel} onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })} className={`${inputCls} font-mono`} />
              </FieldLabel>
              <FieldLabel label="Wholesale Price (Rs.)">
                <input type="number" min={0} step="0.01" value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} className={`${inputCls} font-mono`} />
              </FieldLabel>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#0f2a1f] cursor-pointer">
              <input
                type="checkbox"
                checked={form.prescriptionRequired}
                onChange={(e) => setForm({ ...form, prescriptionRequired: e.target.checked })}
                className="accent-[#0d7a52]"
              />
              Prescription required (Rx) — require verification at POS checkout
            </label>

            {!editing && (
              <div className="pt-3 border-t border-[#dce5e0] space-y-3">
                <p className="text-xs font-semibold text-[#0f2a1f]">Optional Opening Batch</p>
                <div className="grid sm:grid-cols-3 gap-3">
                  <FieldLabel label="Batch Number">
                    <input value={form.batchNumber} onChange={(e) => setForm({ ...form, batchNumber: e.target.value })} className={`${inputCls} font-mono`} placeholder="B-2601" />
                  </FieldLabel>
                  <FieldLabel label="MFG Date">
                    <input type="date" value={form.mfgDate} onChange={(e) => setForm({ ...form, mfgDate: e.target.value })} className={inputCls} />
                  </FieldLabel>
                  <FieldLabel label="Expiry Date">
                    <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className={inputCls} />
                  </FieldLabel>
                  <FieldLabel label="Opening Qty (units)">
                    <input type="number" min={0} value={form.quantityUnits} onChange={(e) => setForm({ ...form, quantityUnits: e.target.value })} className={`${inputCls} font-mono`} />
                  </FieldLabel>
                  <FieldLabel label="Cost Price / Unit (Rs.)">
                    <input type="number" min={0} step="0.01" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} className={`${inputCls} font-mono`} />
                  </FieldLabel>
                  <FieldLabel label="Retail Price / Unit (Rs.)">
                    <input type="number" min={0} step="0.01" value={form.retailPrice} onChange={(e) => setForm({ ...form, retailPrice: e.target.value })} className={`${inputCls} font-mono`} />
                  </FieldLabel>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#dce5e0]">
              <button type="button" onClick={() => setShowAdd(false)} className={btnSecondary}>Cancel</button>
              <button type="submit" className={btnPrimary}>{editing ? 'Save Changes' : 'Create Medicine'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* Barcode Label Generator Modal */}
      {barcodeMed && (
        <Modal
          title={`Barcode Label — ${barcodeMed.name}`}
          subtitle="Printable EAN-13 / Code 128 barcode for shelf labels and USB scanning"
          onClose={() => setBarcodeMed(null)}
          size="sm"
        >
          <div className="space-y-4 text-center">
            <div className="inline-flex gap-1 p-1 bg-[#effaf4] rounded-md border border-[#d8f2e3]">
              {(['EAN13', 'CODE128'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setBarcodeFmt(fmt)}
                  className={`px-3 py-1 text-xs font-semibold rounded ${
                    barcodeFmt === fmt ? 'bg-white text-[#095c3e] border border-[#dce5e0]' : 'text-[#4b6157]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
            <div id="printable-area" className="p-5 bg-white border border-[#dce5e0] rounded-md inline-block">
              <p className="text-xs font-bold tracking-tight">AHMAD MEDICAL STORE</p>
              <p className="text-xs font-medium mt-0.5">{barcodeMed.name}</p>
              <div className="my-2 flex justify-center">
                <BarcodeSvg value={barcodeMed.barcode} format={barcodeFmt} height={54} />
              </div>
              <p className="text-xs font-mono font-semibold">{formatPKR(barcodeMed.retailPrice ?? 0)} / {barcodeMed.sellingUnit}</p>
            </div>
            <div className="flex justify-center">
              <button type="button" onClick={() => window.print()} className={btnPrimary}>
                <Printer className="w-4 h-4" />
                Print Barcode Label
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Batch Breakdown Modal */}
      {batchesMed && (
        <Modal
          title={`Batches — ${batchesMed.name}`}
          subtitle="Batch-wise purchase cost, retail price, stock quantity, and expiry status"
          onClose={() => setBatchesMed(null)}
          size="lg"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
                  <th className="py-2.5 px-3 font-medium">Batch #</th>
                  <th className="py-2.5 px-3 font-medium">MFG</th>
                  <th className="py-2.5 px-3 font-medium">Expiry</th>
                  <th className="py-2.5 px-3 font-medium text-right">Cost</th>
                  <th className="py-2.5 px-3 font-medium text-right">Retail</th>
                  <th className="py-2.5 px-3 font-medium text-right">Stock</th>
                  <th className="py-2.5 px-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef3f0]">
                {(batchesMed.batches ?? []).length === 0 ? (
                  <tr><td colSpan={7} className="py-6 text-center text-[#4b6157]">No batches recorded yet.</td></tr>
                ) : (
                  (batchesMed.batches ?? []).map((b) => {
                    const expired = isBatchExpired(b.expiryDate);
                    return (
                      <tr key={b.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#0f2a1f]">{b.batchNumber}</td>
                        <td className="py-2.5 px-3 font-mono">{formatDatePK(b.mfgDate)}</td>
                        <td className="py-2.5 px-3 font-mono">{formatDatePK(b.expiryDate)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPKR(b.purchasePrice)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPKR(b.retailPrice)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {b.quantityUnits} {batchesMed.sellingUnit}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <StatusText
                            label={expired ? 'Expired (Blocked)' : b.quantityUnits === 0 ? 'Depleted' : 'Sellable'}
                            tone={expired ? 'danger' : b.quantityUnits === 0 ? 'neutral' : 'ok'}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
};

/* Categories & Manufacturers reusable views */
export const SimpleTaxonomyView: React.FC<{
  mode: 'categories' | 'manufacturers';
  categories: Category[];
  manufacturers: Manufacturer[];
  onRefresh: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'warning') => void;
  canEdit: boolean;
}> = ({ mode, categories, manufacturers, onRefresh, onToast, canEdit }) => {
  const [name, setName] = useState('');
  const [extra1, setExtra1] = useState(mode === 'manufacturers' ? 'Pakistan' : '');
  const [extra2, setExtra2] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      if (mode === 'categories') {
        await apiRequest('/api/categories', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), description: extra1.trim() }),
        });
      } else {
        await apiRequest('/api/manufacturers', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim(), country: extra1.trim() || 'Pakistan', phone: extra2.trim() }),
        });
      }
      setName('');
      setExtra1(mode === 'manufacturers' ? 'Pakistan' : '');
      setExtra2('');
      onRefresh();
      onToast(`Added ${mode === 'categories' ? 'category' : 'manufacturer'}`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const rows = mode === 'categories' ? categories : manufacturers;

  return (
    <div className="space-y-5">
      {canEdit && (
        <form onSubmit={handleAdd} className="bg-white border border-[#dce5e0] rounded-lg p-4 grid sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-4">
            <FieldLabel label={mode === 'categories' ? 'Category Name' : 'Manufacturer Name'} required>
              <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </FieldLabel>
          </div>
          <div className={mode === 'categories' ? 'sm:col-span-6' : 'sm:col-span-3'}>
            <FieldLabel label={mode === 'categories' ? 'Description' : 'Country'}>
              <input value={extra1} onChange={(e) => setExtra1(e.target.value)} className={inputCls} />
            </FieldLabel>
          </div>
          {mode === 'manufacturers' && (
            <div className="sm:col-span-3">
              <FieldLabel label="Phone">
                <input value={extra2} onChange={(e) => setExtra2(e.target.value)} className={inputCls} />
              </FieldLabel>
            </div>
          )}
          <div className="sm:col-span-2">
            <button type="submit" className={`${btnPrimary} w-full`}>
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#dce5e0] rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#f6f9f7] border-b border-[#dce5e0] text-left text-[#4b6157]">
              <th className="py-3 px-4 font-medium">Name</th>
              <th className="py-3 px-4 font-medium">{mode === 'categories' ? 'Description' : 'Country'}</th>
              {mode === 'manufacturers' && <th className="py-3 px-4 font-medium">Phone</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef3f0]">
            {rows.map((r: any) => (
              <tr key={r.id} className="hover:bg-[#f9fcfa]">
                <td className="py-3 px-4 font-semibold text-[#0f2a1f]">{r.name}</td>
                <td className="py-3 px-4 text-[#4b6157]">{mode === 'categories' ? r.description || '-' : r.country}</td>
                {mode === 'manufacturers' && <td className="py-3 px-4 font-mono text-[#4b6157]">{r.phone || '-'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
