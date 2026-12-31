// ============================================================
// Workflows Page - Template management + step visualization
// ============================================================

import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { usePermissions } from '../../hooks/usePermissions';
import { STEP_DEFINITIONS, StepType } from '@pms/shared';
import {
  HiOutlinePlus,
  HiOutlinePencil,
  HiOutlineTrash,
  HiOutlineArrowRight,
  HiOutlineTemplate,
} from 'react-icons/hi';
import './Workflows.css';

const STEP_TYPE_OPTIONS = Object.entries(STEP_DEFINITIONS).map(([value, definition]) => ({
  value,
  label: definition.label,
})) as { value: StepType; label: string }[];

interface WorkflowStep {
  id: string;
  name: string;
  sequenceOrder: number;
  estimatedDurationMinutes: number;
  department: { id: string; name: string; type: string };
  machine: { id: string; name: string; code: string } | null;
}

interface Workflow {
  id: string;
  name: string;
  description: string | null;
  materialType: string | null;
  version?: number;
  previousVersionId?: string | null;
  steps: WorkflowStep[];
}

export default function WorkflowsPage() {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canCreate = hasPermission('WORKFLOWS_CREATE');
  const canEdit = hasPermission('WORKFLOWS_EDIT');
  const canDelete = hasPermission('WORKFLOWS_DELETE');

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editWf, setEditWf] = useState<Workflow | null>(null);

  const loadWorkflows = async () => {
    try {
      const [wfRes, deptRes] = await Promise.all([
        api.get('/workflows/templates'),
        api.get('/departments'),
      ]);
      setWorkflows(wfRes.data);
      setDepartments(deptRes.data);
    } catch {
      toast.error(t('workflows.messages.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadWorkflows(); }, []);

  const handleDelete = async (id: string) => {
    if (!confirm(t('workflows.deleteConfirm'))) return;
    try {
      await api.delete(`/workflows/templates/${id}`);
      toast.success(t('workflows.deleteSuccess'));
      loadWorkflows();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('workflows.messages.deleteFailed'));
    }
  };

  const MATERIAL_COLORS: Record<string, string> = {
    WOOD: '#55a630',
    METAL: '#4895ef',
    UPHOLSTERY: '#f4845f',
    PAINTING: '#e040fb',
    MIXED: '#7209b7',
    PURCHASING: '#db2777',
  };

  const DEPT_TYPE_COLOR: Record<string, string> = {
    WOOD_PANELS: '#55a630',
    CARPENTRY: '#84a98c',
    UPHOLSTERY: '#f4845f',
    METAL_FABRICATION: '#4895ef',
    METAL_PAINTING: '#9d4edd',
    WOOD_PAINTING: '#e040fb',
    WAREHOUSE: '#eab308',
    FINISHED_PRODUCT: '#10b981',
    PURCHASING: '#db2777',
  };

  if (loading) return <div className="text-center text-muted mt-4 animate-pulse">{t('common.loading')}</div>;

  return (
    <div className="workflows-page animate-fade-in">
      <div className="page-header">
        <h1>{t('workflows.title')}</h1>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <HiOutlinePlus size={18} /> {t('workflows.newTemplate')}
          </button>
        )}
      </div>

      <div className="wf-grid">
        {workflows.map((wf) => (
          <div key={wf.id} className="wf-card glass-card">
            <div className="wf-card-header">
              <div>
                <h3>
                  <HiOutlineTemplate size={16} />
                  {t(`workflows.templates.${(wf.name || '').replace(/\s+/g, ' ').trim()}`, (wf.name || '').trim())}
                </h3>
                {typeof wf.version === 'number' && (
                  <div className="text-xs text-muted" style={{ marginTop: '0.2rem' }}>
                    {t('workflows.version')} {wf.version}
                  </div>
                )}
                {wf.materialType && (
                  <span className="wf-material" style={{ color: MATERIAL_COLORS[wf.materialType] || 'var(--text-muted)' }}>
                    {t(`materials.${wf.materialType}`, wf.materialType) as string}
                  </span>
                )}
              </div>
              <div className="wf-card-actions">
                {canEdit && (
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditWf(wf)}>
                    <HiOutlinePencil size={14} />
                  </button>
                )}
                {canDelete && (
                  <button className="btn btn-ghost btn-sm" onClick={() => handleDelete(wf.id)}>
                    <HiOutlineTrash size={14} />
                  </button>
                )}
              </div>
            </div>

            {wf.description && <p className="wf-desc text-xs text-muted">{t(`workflows.descriptions.${(wf.description || '').replace(/\s+/g, ' ').trim()}`, (wf.description || '').trim())}</p>}

            {/* -- Unique departments used in this workflow -- */}
            {(() => {
              const usedDepts: { id: string; name: string; type?: string }[] = [];
              wf.steps.forEach(step => {
                if (!usedDepts.find(d => d.id === step.department.id)) {
                  usedDepts.push(step.department);
                }
              });
              const isMulti = usedDepts.length > 1;
              return (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px', alignItems: 'center' }}>
                  {isMulti && (
                    <span style={{
                      display: 'inline-block', padding: '1px 8px', borderRadius: '999px',
                      fontSize: '0.7rem', fontWeight: 700,
                      background: '#7209b722', color: '#7209b7', border: '1px solid #7209b755',
                    }}>
                      Mixed
                    </span>
                  )}
                  {usedDepts.map(dept => {
                    const col = DEPT_TYPE_COLOR[(dept as any).type] || '#6b7280';
                    return (
                      <span key={dept.id} style={{
                        display: 'inline-block', padding: '1px 8px', borderRadius: '999px',
                        fontSize: '0.7rem', fontWeight: 600,
                        background: `${col}22`, color: col, border: `1px solid ${col}55`,
                      }}>
                        {t(`departments.${dept.name}`, { defaultValue: dept.name })}
                      </span>
                    );
                  })}
                </div>
              );
            })()}

            {/* -- Step Pipeline Visualization --------------- */}
            <div className="step-pipeline">
              {wf.steps.map((step, i) => (
                <div key={step.id} className="pipeline-step">
                  <div className="pipeline-node">
                    <span className="pipeline-order">{step.sequenceOrder}</span>
                  </div>
                  <div className="pipeline-info">
                    <span className="pipeline-name">{t(`workflows.stepNames.${step.name}`, step.name)}</span>
                    <span className="pipeline-dept text-xs text-muted">
                      {t(`departments.${step.department.name}`, step.department.name)}
                      {step.machine && ` - ${step.machine.code}`}
                      {` - ${step.estimatedDurationMinutes}${t('common.minutesShort', 'm')}`}
                    </span>
                  </div>
                  {i < wf.steps.length - 1 && (
                    <div className="pipeline-arrow">
                      <HiOutlineArrowRight size={14} />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="wf-footer text-xs text-muted">
              {wf.steps.length} {t('workflows.steps')} - {t('workflows.est')} {wf.steps.reduce((t, s) => t + s.estimatedDurationMinutes, 0)} {t('workflows.totalMinutes')}
            </div>
          </div>
        ))}
      </div>

      {/* -- Create / Edit Modal --------------------------- */}
      {(showCreate || editWf) && (
        <WorkflowFormModal
          workflow={editWf}
          departments={departments}
          onClose={() => { setShowCreate(false); setEditWf(null); }}
          onSaved={() => { setShowCreate(false); setEditWf(null); loadWorkflows(); }}
        />
      )}
    </div>
  );
}

// -- Workflow Form Modal -------------------------------------

interface StepForm {
  name: string;
  stepType: string;
  departmentId: string;
  machineId: string;
  sequenceOrder: number;
  estimatedDurationMinutes: number;
}

function WorkflowFormModal({ workflow, departments, onClose, onSaved }: {
  workflow: Workflow | null;
  departments: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const isEdit = !!workflow;
  const [name, setName] = useState(workflow?.name ? (t(`workflows.templates.${workflow.name.replace(/\s+/g, ' ').trim()}`, workflow.name) as string) : '');
  const [description, setDescription] = useState(workflow?.description ? (t(`workflows.descriptions.${workflow.description.replace(/\s+/g, ' ').trim()}`, workflow.description) as string) : '');
  const [materialType, setMaterialType] = useState((workflow as any)?.materialType || '');
  const [route, setRoute] = useState((workflow as any)?.route || '');
  const [steps, setSteps] = useState<StepForm[]>(
    workflow?.steps?.map((s) => ({
      name: t(`workflows.stepNames.${(s.name || '').replace(/\s+/g, ' ').trim()}`, s.name) as string,
      stepType: (s as any).stepType || 'CUSTOM',
      departmentId: s.department.id,
      machineId: s.machine?.id || '',
      sequenceOrder: s.sequenceOrder,
      estimatedDurationMinutes: s.estimatedDurationMinutes,
    })) || [{ name: '', stepType: 'CUSTOM', departmentId: '', machineId: '', sequenceOrder: 1, estimatedDurationMinutes: 30 }],
  );
  const [saving, setSaving] = useState(false);
  const [machines, setMachines] = useState<any[]>([]);

  // Drag and Drop refs
  const dragItem = useRef<number | null>(null);
  const dragOverItem = useRef<number | null>(null);

  const handleDragStart = (position: number) => {
    dragItem.current = position;
  };

  const handleDragEnter = (position: number) => {
    dragOverItem.current = position;
  };

  const handleDragEnd = () => {
    if (dragItem.current !== null && dragOverItem.current !== null && dragItem.current !== dragOverItem.current) {
      const copySteps = [...steps];
      const draggedStepContent = copySteps[dragItem.current];
      copySteps.splice(dragItem.current, 1);
      copySteps.splice(dragOverItem.current, 0, draggedStepContent);
      setSteps(copySteps.map((s, i) => ({ ...s, sequenceOrder: i + 1 })));
    }
    dragItem.current = null;
    dragOverItem.current = null;
  };

  useEffect(() => {
    api.get('/machines').then((res) => setMachines(res.data));
  }, []);

  const addStep = () => {
    setSteps([...steps, {
      name: '', stepType: 'CUSTOM', departmentId: '', machineId: '',
      sequenceOrder: steps.length + 1, estimatedDurationMinutes: 30,
    }]);
  };

  const removeStep = (index: number) => {
    const newSteps = steps.filter((_, i) => i !== index);
    setSteps(newSteps.map((s, i) => ({ ...s, sequenceOrder: i + 1 })));
  };

  const updateStep = (index: number, field: string, value: any) => {
    setSteps(steps.map((s, i) => i === index ? { ...s, [field]: value } : s));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (steps.some((s) => !s.name || !s.departmentId)) {
      toast.error(t('workflows.allStepsRequired'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name,
        description: description || undefined,
        materialType: materialType || undefined,
        route: route || undefined,
        steps: steps.map((s) => ({
          ...s,
          stepType: s.stepType || 'QUALITY_CONTROL',
          machineId: s.machineId || undefined,
        })),
      };

      if (isEdit) {
        await api.put(`/workflows/templates/${workflow!.id}`, payload);
        toast.success(t('workflows.updateSuccess'));
      } else {
        await api.post('/workflows/templates', payload);
        toast.success(t('workflows.createSuccess'));
      }
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('workflows.messages.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const getMachinesForDept = (deptId: string) =>
    machines.filter((m: any) => m.departmentId === deptId);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content wf-modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4">{isEdit ? t('workflows.editTemplate') : t('workflows.newTemplate')}</h2>
        {isEdit && (
          <p className="text-xs text-muted mb-4">
            {t('workflows.versionHistory')}
          </p>
        )}

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-row">
            <div className="form-group" style={{ flex: 2 }}>
              <label className="label">{t('workflows.name')}</label>
              <input className="input" required placeholder={t('workflows.namePlaceholder') as string}
                value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="label">{t('workflows.materialType', 'Material Type')}</label>
              <select className="select" value={materialType} onChange={(e) => setMaterialType(e.target.value)}>
                <option value="">{t('workflows.none')}</option>
                <option value="WOOD">{t('workflows.wood')}</option>
                <option value="METAL">{t('workflows.metal')}</option>
                <option value="UPHOLSTERY">{t('workflows.upholstery')}</option>
                <option value="MIXED">{t('workflows.mixed')}</option>
                <option value="PURCHASING">{t('workflows.purchasing', 'Purchasing')}</option>
              </select>
            </div>
            <div className="form-group">
              <label className="label">{t('workflows.route', 'Route')}</label>
              <select className="select" value={route} onChange={(e) => setRoute(e.target.value)}>
                <option value="">{t('workflows.general')}</option>
                <option value="WOOD">{t('workflows.wood')}</option>
                <option value="METAL">{t('workflows.metal')}</option>
                <option value="UPHOLSTERY">{t('workflows.upholstery')}</option>
                <option value="PAINTING">{t('workflows.painting')}</option>
                <option value="WAREHOUSE">{t('workflows.warehouse')}</option>
                <option value="PURCHASING">{t('workflows.purchasing', 'Purchasing')}</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="label">{t('workflows.description')}</label>
            <input className="input" placeholder={t('workflows.descPlaceholder') as string}
              value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          {/* -- Steps Editor -------------------------------- */}
          <div className="steps-editor">
            <div className="steps-header">
              <label className="label">{t('workflows.steps')}</label>
              <button type="button" className="btn btn-ghost btn-sm" onClick={addStep}>
                <HiOutlinePlus size={14} /> {t('workflows.addStep')}
              </button>
            </div>
            <p className="text-xs text-muted" style={{ marginBottom: '0.75rem' }}>
              {t('workflows.stepDescription')}
            </p>

            {/* Live dept summary – shows which departments are in use */}
            {(() => {
              const usedDeptIds = [...new Set(steps.map(s => s.departmentId).filter(Boolean))];
              const usedDeptObjs = usedDeptIds.map(id => departments.find((d: any) => d.id === id)).filter(Boolean);
              const isMulti = usedDeptObjs.length > 1;
              if (usedDeptObjs.length === 0) return null;
              return (
                <div style={{
                  display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center',
                  padding: '8px 12px', borderRadius: '8px', marginBottom: '0.75rem',
                  background: 'var(--bg-secondary, rgba(255,255,255,0.04))',
                  border: '1px solid var(--border-color)',
                }}>
                  <span className="text-xs text-muted" style={{ marginRight: '4px' }}>Departments used:</span>
                  {usedDeptObjs.map((dept: any) => {
                    const DEPT_TYPE_COLOR_LOCAL: Record<string, string> = {
                      WOOD_PANELS: '#55a630', CARPENTRY: '#84a98c', UPHOLSTERY: '#f4845f',
                      METAL_FABRICATION: '#4895ef', METAL_PAINTING: '#9d4edd',
                      WOOD_PAINTING: '#e040fb', WAREHOUSE: '#eab308', FINISHED_PRODUCT: '#10b981',
                      PURCHASING: '#db2777',
                    };
                    const col = DEPT_TYPE_COLOR_LOCAL[dept.type] || '#6b7280';
                    return (
                      <span key={dept.id} style={{
                        display: 'inline-block', padding: '2px 10px', borderRadius: '999px',
                        fontSize: '0.72rem', fontWeight: 700,
                        background: `${col}22`, color: col, border: `1px solid ${col}55`,
                      }}>
                        {t(`departments.${dept.name}`, { defaultValue: dept.name })}
                      </span>
                    );
                  })}
                  {isMulti && (
                    <span style={{
                      display: 'inline-block', padding: '2px 10px', borderRadius: '999px',
                      fontSize: '0.72rem', fontWeight: 700,
                      background: '#7209b722', color: '#7209b7', border: '1px solid #7209b755',
                      marginLeft: '4px',
                    }}>
                      ⚡ Multi-Department — consider setting Material Type to Mixed
                    </span>
                  )}
                </div>
              );
            })()}

            {steps.map((step, i) => (
              <div 
                key={i} 
                className="step-row"
                draggable
                onDragStart={() => handleDragStart(i)}
                onDragEnter={() => handleDragEnter(i)}
                onDragEnd={handleDragEnd}
                onDragOver={(e) => e.preventDefault()}
                style={{ cursor: 'grab' }}
                title={t('workflows.dragToReorder', 'Drag to reorder') as string}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="step-number" style={{ cursor: 'grab' }}>{step.sequenceOrder}</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', opacity: 0.5 }}>
                    <div style={{ width: '12px', height: '2px', background: 'currentColor' }} />
                    <div style={{ width: '12px', height: '2px', background: 'currentColor' }} />
                    <div style={{ width: '12px', height: '2px', background: 'currentColor' }} />
                  </div>
                </div>
                <input className="input" placeholder={t('workflows.stepName') as string} required
                  value={step.name} onChange={(e) => updateStep(i, 'name', e.target.value)} />
                <select className="select" value={step.stepType} onChange={(e) => updateStep(i, 'stepType', e.target.value)}>
                  {STEP_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {t(`workflows.stepTypes.${option.value}`, option.label)}
                    </option>
                  ))}
                </select>
                <select className="select" required
                  value={step.departmentId} onChange={(e) => updateStep(i, 'departmentId', e.target.value)}>
                  <option value="">{t('workflows.sectionOpt')}</option>
                  {departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select className="select" value={step.machineId} onChange={(e) => updateStep(i, 'machineId', e.target.value)}>
                  <option value="">{t('workflows.machineOpt')}</option>
                  {getMachinesForDept(step.departmentId).map((m: any) => (
                    <option key={m.id} value={m.id}>{m.code} - {m.name}</option>
                  ))}
                </select>
                <input type="number" className="input" style={{ width: 80 }} min={1} placeholder="Min"
                  value={step.estimatedDurationMinutes}
                  onChange={(e) => updateStep(i, 'estimatedDurationMinutes', Number(e.target.value))} />
                {steps.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeStep(i)}>
                    <HiOutlineTrash size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('orderForm.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('workflows.saving') : isEdit ? t('workflows.update') : t('workflows.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
