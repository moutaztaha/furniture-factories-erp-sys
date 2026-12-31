import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { planningApi } from '../../api/planning';
import { FiPlus, FiArrowUp, FiArrowDown, FiActivity, FiAlertCircle, FiBox, FiBell } from 'react-icons/fi';
import './StockControl.css';

export default function StockControlPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('inventory');
  const [materials, setMaterials] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Location Management Modal
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [locationForm, setLocationForm] = useState({ id: '', name: '', description: '', isDefault: false });
  const [isEditingLocation, setIsEditingLocation] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [movementForm, setMovementForm] = useState({
    materialId: '',
    type: 'IN',
    quantity: 1,
    referenceType: '',
    referenceId: '',
    locationId: '',
    notes: ''
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [matRes, movRes, catRes, locRes] = await Promise.all([
        planningApi.listMaterials({ pageSize: 1000 }),
        planningApi.listStockMovements(),
        planningApi.listCategories(),
        planningApi.listLocations()
      ]);
      
      // Fallback: listCategories might not be in planningApi yet, let's check
      let cats = [];
      try {
        const res = await planningApi.listCategories();
        cats = res.data;
      } catch (e) {
        // Try direct call if not in planningApi object
        const res = await planningApi.listMaterials({ pageSize: 1000 }).then(() => ({ data: [] })); // Dummy
      }

      setMaterials(matRes.data.data || []);
      setMovements(movRes.data || []);
      setCategories(catRes.data || []);
      setLocations(locRes.data || []);

      // Set default location if available
      const defaultLoc = locRes.data?.find((l: any) => l.isDefault);
      if (defaultLoc) {
        setMovementForm(prev => ({ ...prev, locationId: defaultLoc.id }));
      }
    } catch (err: any) {
      toast.error(t('common.loadError') || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await planningApi.createStockMovement({
        materialId: movementForm.materialId,
        type: movementForm.type,
        quantity: Number(movementForm.quantity),
        referenceType: movementForm.referenceType,
        referenceId: movementForm.referenceId,
        locationId: movementForm.locationId || undefined
      });
      toast.success(t('common.saved') || 'Movement recorded successfully');
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to record movement');
    }
  };

  const dashboardData = {
    totalMaterials: materials.length,
    lowStock: materials.filter(m => {
      const available = m.stockLevels?.[0]?.quantityAvailable || 0;
      return available > 0 && available <= (m.reorderPoint || 10);
    }).length,
    critical: materials.filter(m => (m.stockLevels?.[0]?.quantityAvailable || 0) <= 0).length,
    alerts: 0 // Mocked for now, can implement proper alerts later
  };

  return (
    <div className="stock-control-page">
      <div className="stock-header">
        <h1>{t('auto.inventory_management') || 'Inventory Management'}</h1>
        <button className="btn-primary-action" onClick={() => setIsModalOpen(true)}>
          <FiPlus /> {t('auto.record_movement') || 'Record Movement'}
        </button>
      </div>

      <div className="stock-dashboard">
        <div className="dashboard-card">
          <div className="card-icon icon-blue"><FiBox /></div>
          <div className="card-content">
            <h3>{t('auto.total_materials') || 'Total Materials'}</h3>
            <p>{dashboardData.totalMaterials}</p>
          </div>
        </div>
        <div className="dashboard-card">
          <div className="card-icon icon-orange"><FiAlertCircle /></div>
          <div className="card-content">
            <h3>{t('auto.low_stock_items') || 'Low Stock'}</h3>
            <p>{dashboardData.lowStock}</p>
          </div>
        </div>
        <div className="dashboard-card">
          <div className="card-icon icon-red"><FiActivity /></div>
          <div className="card-content">
            <h3>{t('auto.critical_stock') || 'Critical Stock'}</h3>
            <p>{dashboardData.critical}</p>
          </div>
        </div>
        <div className="dashboard-card">
          <div className="card-icon icon-green"><FiBell /></div>
          <div className="card-content">
            <h3>{t('auto.active_alerts') || 'Active Alerts'}</h3>
            <p>{dashboardData.alerts}</p>
          </div>
        </div>
      </div>

      <div className="stock-tabs">
        <button className={`stock-tab ${activeTab === 'inventory' ? 'active' : ''}`} onClick={() => setActiveTab('inventory')}>
          Inventory Overview
        </button>
        <button className={`stock-tab ${activeTab === 'movements' ? 'active' : ''}`} onClick={() => setActiveTab('movements')}>
          Stock Movements
        </button>
        <button className={`stock-tab ${activeTab === 'locations' ? 'active' : ''}`} onClick={() => setActiveTab('locations')}>
          Locations
        </button>
      </div>

      {loading ? (
        <div className="text-muted text-center" style={{ padding: '40px' }}>Loading...</div>
      ) : activeTab === 'inventory' ? (
        <div className="stock-table-container">
          <table className="stock-table">
            <thead>
              <tr>
                <th>Material</th>
                <th>Category</th>
                <th>Current Stock</th>
                <th>Stock Level</th>
                <th>Dimensions (mm)</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {materials.map(mat => {
                const available = mat.stockLevels?.[0]?.quantityAvailable || 0;
                const max = 100; // Mock max for progress bar
                const percent = Math.min((available / max) * 100, 100);
                const isCritical = available <= 0;
                
                return (
                  <tr key={mat.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{mat.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{mat.code} • {mat.unit}</div>
                    </td>
                    <td>
                      {categories.find(c => c.id === mat.category)?.name || mat.category}
                    </td>
                    <td style={{ fontWeight: 500 }}>{available}</td>
                    <td>
                      <div className="stock-progress-container">
                        <div 
                          className="stock-progress-bar" 
                          style={{ 
                            width: `${percent}%`,
                            background: isCritical ? '#ef4444' : percent < 30 ? '#f59e0b' : '#10b981'
                          }} 
                        />
                      </div>
                      <span className="stock-progress-text">{available} / {max}</span>
                    </td>
                    <td>
                      {mat.defaultSheetHeight || mat.defaultSheetWidth || mat.thickness ? (
                        `${mat.defaultSheetHeight || 0} × ${mat.defaultSheetWidth || 0} × ${mat.thickness || 0}`
                      ) : '-'}
                    </td>
                    <td>
                      {mat.stockLevels?.map((level: any) => (
                        <div key={level.id} style={{ fontSize: '0.85rem' }}>
                          <span style={{ fontWeight: 600 }}>{level.location?.name || 'Main'}:</span> {level.quantityAvailable}
                        </div>
                      ))}
                      {(!mat.stockLevels || mat.stockLevels.length === 0) && 'No stock'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'movements' ? (
        <div className="stock-table-container">
          <table className="stock-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Material</th>
                <th>Type</th>
                <th>Quantity</th>
                <th>Location</th>
                <th>Reference</th>
              </tr>
            </thead>
            <tbody>
              {movements.map(mov => (
                <tr key={mov.id}>
                  <td>{new Date(mov.createdAt).toLocaleString()}</td>
                  <td>{mov.material?.name || 'Unknown'}</td>
                  <td>
                    <span className={`stock-tag ${mov.type === 'IN' ? 'tag-success' : 'tag-danger'}`}>
                      {mov.type === 'IN' ? <FiArrowUp /> : <FiArrowDown />} {mov.type}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>
                    {mov.type === 'IN' ? '+' : '-'}{mov.quantity} {mov.material?.unit}
                  </td>
                  <td>{mov.location?.name || 'Main'}</td>
                  <td>{mov.referenceType ? `${mov.referenceType} #${mov.referenceId || ''}` : 'Manual'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'locations' ? (
        <div className="stock-locations-container">
          <div className="locations-header">
            <h3>Warehouse Locations</h3>
            <button className="btn-secondary" onClick={() => {
              setIsEditingLocation(false);
              setLocationForm({ id: '', name: '', description: '', isDefault: false });
              setIsLocationModalOpen(true);
            }}>
              <FiPlus /> Add Location
            </button>
          </div>
          <table className="stock-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Description</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {locations.map(loc => (
                <tr key={loc.id}>
                  <td style={{ fontWeight: 600 }}>{loc.name}</td>
                  <td>{loc.description}</td>
                  <td>{loc.isDefault ? <span className="stock-tag tag-success">Default</span> : <span className="stock-tag">Standard</span>}</td>
                  <td>
                    <button className="btn-icon" title="Edit" onClick={() => {
                      setIsEditingLocation(true);
                      setLocationForm(loc);
                      setIsLocationModalOpen(true);
                    }}>✏️</button>
                    <button className="btn-icon" title="Delete" onClick={async () => {
                      if (window.confirm('Delete this location?')) {
                        try {
                          await planningApi.deleteLocation(loc.id);
                          loadData();
                        } catch (e: any) {
                          toast.error(e.response?.data?.message || 'Delete failed');
                        }
                      }
                    }}>🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {isModalOpen && (
        <div className="stock-modal-overlay">
          <div className="stock-modal">
            <div className="modal-header">
              <h2>Record Stock Movement</h2>
              <button className="btn-close" onClick={() => setIsModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={handleRecordMovement}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Material</label>
                  <select 
                    className="form-control" 
                    required 
                    value={movementForm.materialId}
                    onChange={e => setMovementForm({...movementForm, materialId: e.target.value})}
                  >
                    <option value="">Select Material</option>
                    {materials.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} (Current: {m.stockLevels?.[0]?.quantityAvailable || 0} {m.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="row">
                  <div className="col">
                    <label className="form-label">Movement Type</label>
                    <select 
                      className="form-control"
                      value={movementForm.type}
                      onChange={e => setMovementForm({...movementForm, type: e.target.value})}
                    >
                      <option value="IN">Stock IN</option>
                      <option value="OUT">Stock OUT</option>
                    </select>
                  </div>
                  <div className="col">
                    <label className="form-label">Quantity</label>
                    <input 
                      type="number" 
                      className="form-control" 
                      required 
                      min="0.01" 
                      step="0.01"
                      value={movementForm.quantity}
                      onChange={e => setMovementForm({...movementForm, quantity: Number(e.target.value)})}
                    />
                  </div>
                </div>
                <div className="row">
                  <div className="col">
                    <label className="form-label">Reference Type</label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder="e.g. PO, Manual"
                      value={movementForm.referenceType}
                      onChange={e => setMovementForm({...movementForm, referenceType: e.target.value})}
                    />
                  </div>
                  <div className="col">
                    <label className="form-label">Reference ID</label>
                    <input 
                      type="text" 
                      className="form-control" 
                      placeholder="e.g. PO-001"
                      value={movementForm.referenceId}
                      onChange={e => setMovementForm({...movementForm, referenceId: e.target.value})}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <select 
                    className="form-control" 
                    required 
                    value={movementForm.locationId}
                    onChange={e => setMovementForm({...movementForm, locationId: e.target.value})}
                  >
                    <option value="">Select Location</option>
                    {locations.map(loc => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name} {loc.isDefault ? '(Default)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setIsModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Record Movement</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isLocationModalOpen && (
        <div className="stock-modal-overlay">
          <div className="stock-modal">
            <div className="modal-header">
              <h2>{isEditingLocation ? 'Edit Location' : 'Add Location'}</h2>
              <button className="btn-close" onClick={() => setIsLocationModalOpen(false)}>&times;</button>
            </div>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                if (isEditingLocation) {
                  await planningApi.updateLocation(locationForm.id, locationForm);
                } else {
                  const { id, ...payload } = locationForm;
                  await planningApi.createLocation(payload);
                }
                setIsLocationModalOpen(false);
                loadData();
              } catch (e: any) {
                toast.error('Failed to save location');
              }
            }}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Name</label>
                  <input 
                    className="form-control" 
                    required 
                    value={locationForm.name}
                    onChange={e => setLocationForm({...locationForm, name: e.target.value})}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Description</label>
                  <input 
                    className="form-control" 
                    value={locationForm.description}
                    onChange={e => setLocationForm({...locationForm, description: e.target.value})}
                  />
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input 
                    type="checkbox" 
                    checked={locationForm.isDefault}
                    onChange={e => setLocationForm({...locationForm, isDefault: e.target.checked})}
                  />
                  <label className="form-label" style={{ marginBottom: 0 }}>Set as Default Location</label>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setIsLocationModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary">Save Location</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
