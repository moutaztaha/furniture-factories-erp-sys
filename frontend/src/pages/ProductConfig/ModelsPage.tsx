import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { productConfigApi } from '../../api/productConfig';
import { planningApi } from '../../api/planning';
import './ProductConfig.css';

export default function ModelsPage() {
  const { t } = useTranslation();
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ code: '', name: '', category: 'desk', isActive: true, defaultConstructionMethodId: '' });
  const [duplicateTarget, setDuplicateTarget] = useState<string>('');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | ''>('');
  const [constructionMethods, setConstructionMethods] = useState<any[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const categories = [...new Set(models.map((m) => m.category).filter(Boolean))].sort();

  const load = async () => {
    try {
      setLoading(true);
      const { data } = await productConfigApi.listModels();
      setModels(data);
    } catch {
      toast.error(t('common.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    planningApi.listConstructionMethods().then((r: any) => setConstructionMethods(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedModelId) {
      const selected = models.find((m) => m.id === selectedModelId);
      if (selected) {
        setForm({
          code: selected.code,
          name: selected.name,
          category: selected.category,
          isActive: selected.isActive,
          defaultConstructionMethodId: selected.defaultConstructionMethodId || '',
        });
      }
    } else {
      setForm({ code: '', name: '', category: 'desk', isActive: true, defaultConstructionMethodId: '' });
    }
  }, [selectedModelId, models]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (selectedModelId) {
        await productConfigApi.updateModel(selectedModelId, form);
        toast.success(t('common.saved'));
      } else {
        await productConfigApi.createModel(form);
        setForm({ code: '', name: '', category: 'desk', isActive: true, defaultConstructionMethodId: '' });
        toast.success(t('common.saved'));
      }
      load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed'));
    }
  };

  const deleteModel = async () => {
    if (!selectedModelId) return;
    if (!confirm(t('pc.confirmDeleteModel', 'Are you sure you want to delete this model? This action cannot be undone.'))) return;
    try {
      await productConfigApi.deleteModel(selectedModelId);
      toast.success(t('common.deleted'));
      setSelectedModelId('');
      load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.deleteFailed'));
    }
  };

  const duplicateModel = async (id: string) => {
    const source = models.find((model) => model.id === id);
    if (!source) return;
    try {
      await productConfigApi.duplicateModel(id, {
        code: `${source.code}-COPY`,
        name: `${source.name} Copy`,
      });
      toast.success(t('common.saved'));
      load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.saveFailed'));
    }
  };

  const duplicate = async () => {
    if (!duplicateTarget) return;
    await duplicateModel(duplicateTarget);
    setDuplicateTarget('');
  };

  const filteredModels = models.filter((model) => {
    const matchesSearch = !search ||
      model.name?.toLowerCase().includes(search.toLowerCase()) ||
      model.code?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = !categoryFilter || model.category === categoryFilter;
    const matchesStatus = !statusFilter ||
      (statusFilter === 'active' ? model.isActive : !model.isActive);
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setStatusFilter('');
  };

  const selectedModel = models.find((m) => m.id === selectedModelId);
  const selectedImages: any[] = selectedModel?.imagesJson || [];

  const handleUploadImage = async (files: FileList | null) => {
    if (!files || !selectedModelId) return;
    for (let i = 0; i < files.length; i++) {
      try {
        await productConfigApi.uploadModelImage(selectedModelId, files[i]);
        toast.success(`Uploaded ${files[i].name}`);
      } catch (error: any) {
        toast.error(error.response?.data?.message || 'Upload failed');
      }
    }
    load();
  };

  const handleDeleteImage = async (index: number) => {
    if (!selectedModelId) return;
    try {
      await productConfigApi.deleteModelImage(selectedModelId, index);
      toast.success(t('common.deleted'));
      load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || t('common.deleteFailed'));
    }
  };

  return (
    <div className="pc-page">
      <div className="pc-header">
        <div>
          <h1>{t('modules.models')}</h1>
          <p className="text-muted">{t('pc.modelsDesc')}</p>
        </div>
      </div>

      <div className="pc-grid">
        {/* Left panel — Model list */}
        <div className="pc-card">
          <h3>{t('modules.models')}</h3>
          <div className="pc-row" style={{ gap: '0.5rem', marginBottom: '0.75rem' }}>
            <input
              className="input"
              placeholder={t('common.search', 'Search...')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1 }}
            />
            <select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={{ minWidth: '140px' }}>
              <option value="">{t('pc.allCategories', 'All categories')}</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} aria-label={t('pc.statusFilter', 'Filter by status')} style={{ minWidth: '120px' }}>
              <option value="">{t('pc.allStatuses', 'All statuses')}</option>
              <option value="active">{t('pc.active')}</option>
              <option value="inactive">{t('pc.inactive')}</option>
            </select>
            {(search || categoryFilter || statusFilter) && (
              <button className="btn btn-outline btn-sm" onClick={clearFilters} type="button">
                ✕ {t('common.clear', 'Clear')}
              </button>
            )}
          </div>
          {loading ? <div className="text-muted">{t('common.loading')}</div> : (
            <div className="pc-list">
              {filteredModels.map((model) => (
                <div
                  key={model.id}
                  className={`pc-list-item ${selectedModelId === model.id ? 'pc-list-item--active' : ''}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedModelId(model.id)}
                >
                  <div className="pc-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 700 }}>{model.name}</div>
                      <div className="text-muted text-sm">
                        {model.code} • {model.category}
                        {model.imagesJson?.length > 0 && ` • 📎 ${model.imagesJson.length} images`}
                        {model.defaultConstructionMethodId && (
                          <> • <span className="pc-tag" style={{ fontSize: '0.65rem' }}>
                            {constructionMethods.find((cm) => cm.id === model.defaultConstructionMethodId)?.name || t('pc.defaultMethod', 'Default method')}
                          </span></>
                        )}
                      </div>
                    </div>
                    <div className="pc-row" style={{ gap: '6px', alignItems: 'center' }}>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        title={t('pc.duplicateModel')}
                        onClick={(e) => { e.stopPropagation(); duplicateModel(model.id); }}
                      >
                        📋
                      </button>
                      <span className="pc-tag">{model.isActive ? t('pc.active') : t('pc.inactive')}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right panel — Create / Edit / Details / Images */}
        <div className="pc-card">
          {/* Create / Edit model form */}
          <div className="pc-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <h3 style={{ margin: 0 }}>{selectedModelId ? t('pc.editModel') : t('pc.createModel')}</h3>
            {selectedModelId && (
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() => setSelectedModelId('')}
              >
                + {t('pc.createNewModel', 'Create New Model')}
              </button>
            )}
          </div>
          <form onSubmit={submit} className="pc-list">
            <div className="pc-row">
              <div className="pc-field">
                <label htmlFor="model-code">{t('pc.modelCode')}</label>
                <input id="model-code" className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
              </div>
              <div className="pc-field">
                <label htmlFor="model-category">{t('pc.category')}</label>
                <input
                  id="model-category"
                  className="input"
                  list="model-categories"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  required
                />
                <datalist id="model-categories">
                  {categories.map((c) => <option key={c} value={c} />)}
                </datalist>
              </div>
            </div>
            <div className="pc-field">
              <label htmlFor="model-name">{t('pc.modelName')}</label>
              <input id="model-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="pc-field">
              <label htmlFor="model-default-method">{t('pc.defaultConstructionMethod', 'Default Construction Method')}</label>
              <select
                id="model-default-method"
                className="select"
                value={form.defaultConstructionMethodId}
                onChange={(e) => setForm({ ...form, defaultConstructionMethodId: e.target.value })}
              >
                <option value="">{t('pc.none', 'None')}</option>
                {constructionMethods.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              {t('pc.active')}
            </label>
            <div className="pc-row" style={{ gap: '0.5rem' }}>
              <button className="btn btn-primary" type="submit" style={{ flex: 1 }}>
                {selectedModelId ? t('common.saveChanges', 'Save Changes') : t('pc.createModel')}
              </button>
              {selectedModelId && (
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={deleteModel}
                  style={{ background: '#ef4444', color: '#fff', border: 'none' }}
                >
                  {t('pc.deleteModel')}
                </button>
              )}
            </div>
          </form>

          <div style={{ height: 1, background: 'var(--border-color)', margin: '1rem 0' }} />

          {/* Duplicate */}
          <h3>{t('pc.duplicateModel')}</h3>
          <div className="pc-list">
            <select className="select" value={duplicateTarget} onChange={(e) => setDuplicateTarget(e.target.value)}>
              <option value="">{t('pc.selectModel')}</option>
              {models.map((model) => <option key={model.id} value={model.id}>{model.code} - {model.name}</option>)}
            </select>
            <button className="btn btn-secondary" type="button" onClick={duplicate}>{t('pc.duplicateModel')}</button>
          </div>

          {/* Reference Drawings — show only when a model is selected */}
          {selectedModel && (
            <>
              <div style={{ height: 1, background: 'var(--border-color)', margin: '1rem 0' }} />
              <h3>📐 Reference Drawings — {selectedModel.name}</h3>
              <p className="text-muted text-sm" style={{ marginBottom: '0.75rem' }}>
                Attach design drawings so the sales team knows exactly which design to configure.
              </p>

              {/* Image gallery */}
              {selectedImages.length > 0 && (
                <div className="model-images-gallery">
                  {selectedImages.map((img: any, idx: number) => (
                    <div key={idx} className="model-image-card">
                      <img
                        src={img.filePath}
                        alt={img.fileName}
                        className="model-image-preview"
                        onClick={() => window.open(img.filePath, '_blank')}
                      />
                      <div className="model-image-meta">
                        <span className="text-sm">{img.fileName}</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleDeleteImage(idx)}>🗑️</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Upload button */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => { handleUploadImage(e.target.files); e.target.value = ''; }}
              />
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{ marginTop: '0.5rem' }}
              >
                📎 Upload Drawing Images
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
