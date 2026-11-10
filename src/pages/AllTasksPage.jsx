import React, { useState } from 'react';
import { useDataContext } from '../context/SupabaseDataContext';
import { getDisplayStatus, getStatusBadgeClass, getActionableUnits, calculateUserEfficiency, isLowestLevelActionableUnit } from '../lib/statusUtils';
import { fmtDate, getISTDateString } from '../lib/dateUtils';
import FilterBar from '../components/common/FilterBar';
import CompletionPanel from '../components/common/CompletionPanel';
import FollowUpModal from '../components/common/FollowUpModal';

const PRIORITY_COLOR = {
  Critical: 'bg-red-100 text-red-700',
  High:     'bg-orange-100 text-orange-700',
  Medium:   'bg-blue-100 text-blue-700',
  Low:      'bg-surface-container text-on-surface-variant',
};
const getPriorityColor = (p) => PRIORITY_COLOR[p] ?? PRIORITY_COLOR.Low;
const STATUS_ORDER = { Overdue: 0, 'Not Started': 1, Assigned: 2, Ongoing: 3, Completed: 4 };
const sortByStatus = (items) =>
  [...items].sort((a, b) => (STATUS_ORDER[getDisplayStatus(a)] ?? 5) - (STATUS_ORDER[getDisplayStatus(b)] ?? 5));

const todayStr      = () => getISTDateString();
const offsetDate    = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return getISTDateString(d); };
const weekMondayStr = () => { const d = new Date(); const day = d.getDay(); d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day)); return getISTDateString(d); };
const getCompletedDate = (item) => item.completed_at ? item.completed_at.split('T')[0] : '';
const getAvatarInitials = (name) => {
  if (!name) return 'U';
  const s = name.split(' ');
  return s.length > 1 ? (s[0][0] + s[1][0]).toUpperCase() : name.substring(0, 2).toUpperCase();
};

const getResolutionStatus = (item) => {
  if (!item.expected_date) return { label: 'Completed On Time', cls: 'bg-green-100 text-green-700' };
  const due = new Date(item.expected_date + 'T00:00:00');
  const completedOn = new Date(item.completed_at ?? new Date());
  completedOn.setHours(0, 0, 0, 0);
  const diff = Math.round((completedOn - due) / 86400000);
  if (diff < 0)  return { label: `Completed Early (${-diff}d)`, cls: 'bg-blue-100 text-blue-700' };
  if (diff === 0) return { label: 'Completed On Time', cls: 'bg-green-100 text-green-700' };
  return { label: `Completed Late (${diff}d)`, cls: 'bg-orange-100 text-orange-700' };
};


function DeleteBtn({ onConfirm }) {
  return (
    <button onClick={onConfirm} className="flex items-center gap-1.5 bg-white border border-red-200 text-red-600 text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-red-50">
      <span className="material-symbols-outlined text-[14px]">delete</span> Delete
    </button>
  );
}

function ActivityTimeline({ item, workItems, onViewDetail }) {
  const events = [];

  events.push({
    label: `${item.type || 'Task'} Created`,
    date: item.created_at,
    icon: 'add_circle',
    color: 'text-blue-500 bg-blue-100',
  });

  if (item.status === 'Ongoing' || item.status === 'Completed') {
    events.push({
      label: `${item.type || 'Task'} Started`,
      date: item.updated_at || item.created_at,
      icon: 'play_circle',
      color: 'text-indigo-500 bg-indigo-100',
    });
  }

  if (item.status === 'Completed' && item.completed_at) {
    events.push({
      label: `${item.type || 'Task'} Completed`,
      date: item.completed_at,
      icon: 'check_circle',
      color: 'text-green-500 bg-green-100',
    });
  }

  const followUps = (workItems || []).filter(w => w.linked_to === item.id);
  followUps.forEach(fu => {
    events.push({
      label: `Created Follow-up ${fu.title}`,
      date: fu.created_at,
      icon: 'subdirectory_arrow_right',
      color: 'text-purple-500 bg-purple-100',
      targetItem: fu,
    });
    if (fu.status === 'Completed' && fu.completed_at) {
      events.push({
        label: `Follow-up "${fu.title}" Completed`,
        date: fu.completed_at,
        icon: 'done_all',
        color: 'text-emerald-500 bg-emerald-100',
      });
    }
  });

  events.sort((a, b) => new Date(a.date) - new Date(b.date));

  return (
    <div className="flex flex-col gap-3 mt-2 pl-1">
      <span className="text-[10px] font-black uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
        <span className="material-symbols-outlined text-[13px]">history</span>Activity Timeline
      </span>
      <div className="relative border-l-2 border-outline-variant/40 ml-2 pl-4 flex flex-col gap-3">
        {events.map((ev, idx) => (
          <div key={idx} className="relative flex items-start gap-3">
            <div className={`absolute -left-[25px] w-4 h-4 rounded-full flex items-center justify-center border-2 border-white ${ev.color} flex-shrink-0 shadow-sm`}>
              <span className="material-symbols-outlined text-[9px] font-bold">{ev.icon}</span>
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              {ev.targetItem && onViewDetail ? (
                <button
                  type="button"
                  onClick={() => onViewDetail(ev.targetItem)}
                  className="text-xs font-bold text-indigo-600 hover:underline text-left block"
                >
                  {ev.label}
                </button>
              ) : (
                <p className="text-xs font-semibold text-on-surface leading-tight">{ev.label}</p>
              )}
              <p className="text-[9px] text-on-surface-variant font-medium mt-0.5">
                {new Date(ev.date).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ExpandedContent({ item, profiles, containers, workItems, currentUser, onEdit, onStart, onComplete, onDelete, onFollowUp, onViewDetail, showActions = true }) {
  const container  = (containers || []).find(c => c.id === item.container_id) ?? null;
  const parentItem = (workItems  || []).find(w => w.id === item.parent_id)   ?? null;
  const parentTask = parentItem && !['Phase', 'Project', 'Event'].includes(parentItem.type) ? parentItem : null;
  const phaseItem  = parentItem?.type === 'Phase' ? parentItem : null;
  const assigneeName = (profiles || []).find(p => p.id === item.assignee_id)?.name ?? 'Unassigned';
  const ds = getDisplayStatus(item);

  const sourceItem = item.linked_to ? (workItems || []).find(w => w.id === item.linked_to) : null;
  const followUps = (workItems || []).filter(w => w.linked_to === item.id);

  return (
    <div className="px-5 py-4 flex flex-col gap-3">
      {sourceItem && (
        <div className="flex items-center gap-2 bg-indigo-50/30 border border-indigo-100 rounded-xl px-4 py-2 text-xs text-indigo-900">
          <span className="font-bold">Follow-up of:</span>
          <span>{sourceItem.title}</span>
        </div>
      )}

      {(container || parentTask || phaseItem) && (
        <div className="flex items-center gap-2 flex-wrap bg-white rounded-xl border border-outline-variant/20 px-3 py-2.5">
          {container && (
            <span className="font-bold text-sm text-on-surface flex items-center gap-1.5">
              <span className={`material-symbols-outlined text-[17px] ${container.type === 'Project' ? 'text-indigo-500' : 'text-emerald-500'}`}
                style={{ fontVariationSettings: "'FILL' 1" }}>
                {container.type === 'Project' ? 'folder_open' : 'event'}
              </span>
              {container.title}
            </span>
          )}
          {phaseItem && <span className="text-xs text-on-surface-variant">→ {phaseItem.title}</span>}
          {parentTask && (
            <span className="text-xs text-on-surface-variant flex items-center gap-1">
              ↳ <strong className="text-on-surface font-semibold ml-0.5">{parentTask.title}</strong>
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 text-xs flex-wrap">
        <span className="flex items-center gap-1.5 text-on-surface-variant">
          <span className="material-symbols-outlined text-[13px]">person</span>{assigneeName}
        </span>
        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${getStatusBadgeClass(ds)}`}>{ds}</span>
        {item.priority && <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${getPriorityColor(item.priority)}`}>{item.priority}</span>}
        {item.expected_date && (
          <span className="flex items-center gap-1.5 text-on-surface-variant">
            <span className="material-symbols-outlined text-[13px]">calendar_today</span>{fmtDate(item.expected_date)}
          </span>
        )}
      </div>

      {item.description && <p className="text-sm text-on-surface-variant leading-relaxed">{item.description}</p>}

      {(item.completion_note || item.completion_tag) && (
        <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 flex flex-col gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-green-700 flex items-center gap-1">
            <span className="material-symbols-outlined text-[13px]">summarize</span>Completion Report
          </span>
          {item.completion_tag && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-200 text-green-800 self-start">{item.completion_tag}</span>
          )}
          {item.completion_note && (
            <p className="text-sm text-green-900 leading-relaxed">{item.completion_note}</p>
          )}
        </div>
      )}

      {/* Follow-up Items Section */}
      {followUps.length > 0 && (
        <div className="flex flex-col gap-1.5 bg-indigo-50/20 border border-indigo-100/30 rounded-xl p-3.5 mt-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 flex items-center gap-1">
            <span className="material-symbols-outlined text-[13px]">list_alt</span>Follow-up Items
          </span>
          <div className="flex flex-col gap-2 pl-1 border-l-2 border-indigo-200/50">
            {followUps.map(fu => {
              const fuDs = getDisplayStatus(fu);
              const fuBadge = fuDs === 'Completed' ? 'bg-green-100 text-green-700' : fuDs === 'Overdue' ? 'bg-red-100 text-red-700' : 'bg-surface-container text-on-surface-variant';
              const fuAssignee = (profiles || []).find(p => p.id === fu.assignee_id)?.name || 'Unassigned';
              return (
                <div key={fu.id} className="flex items-center justify-between text-xs gap-3 hover:bg-white/80 p-1.5 rounded transition-colors cursor-pointer" onClick={() => onViewDetail && onViewDetail(fu)}>
                  <span className="font-semibold text-indigo-900 hover:underline flex-1 truncate">{fu.title}</span>
                  <span className="text-[10px] text-on-surface-variant/80">{fuAssignee.split(' ')[0]}</span>
                  <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded flex-shrink-0 ${fuBadge}`}>{fuDs}</span>
                  <span className="text-[10px] text-on-surface-variant/60">{fu.expected_date ? fmtDate(fu.expected_date) : '—'}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Activity Timeline */}
      <ActivityTimeline item={item} workItems={workItems} onViewDetail={onViewDetail} />

      {/* Create Follow-up Button */}
      {onFollowUp && currentUser?.role === 'Admin' && (
        <button 
          onClick={() => onFollowUp(item)} 
          className="flex items-center justify-center gap-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-2 rounded-xl self-start mt-2 shadow-sm transition-all active:scale-95"
        >
          <span className="material-symbols-outlined text-[16px]">add_circle</span> Create Follow-up
        </button>
      )}

      {showActions && (
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex gap-2 flex-wrap">
            {(item.status === 'Assigned' || item.status === 'Not Started') && (currentUser?.role === 'Admin' || item.assignee_id === currentUser?.id) && (
              <button onClick={() => onStart(item.id)} className="flex items-center gap-1.5 bg-primary text-white text-xs font-bold px-3 py-1.5 rounded-lg hover:opacity-90">
                <span className="material-symbols-outlined text-[14px]">play_arrow</span> Start
              </button>
            )}
            {item.status !== 'Completed' && (currentUser?.role === 'Admin' || item.assignee_id === currentUser?.id) && (
              <button onClick={() => onComplete(item.id)} className="flex items-center gap-1.5 bg-green-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg hover:opacity-90">
                <span className="material-symbols-outlined text-[14px]">check_circle</span> Complete &amp; Report
              </button>
            )}
            {currentUser?.role === 'Admin' && (
              <button onClick={onEdit} className="flex items-center gap-1.5 bg-white border border-outline-variant/40 text-on-surface-variant text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-surface-container">
                <span className="material-symbols-outlined text-[14px]">edit</span> Edit
              </button>
            )}
            {currentUser?.role === 'Admin' && <DeleteBtn onConfirm={() => onDelete(item.id)} />}
          </div>
        </div>
      )}
    </div>
  );
}

function EditItemModal({ item, profiles, _workItems, onClose, onSave }) {
  const { leaveRequests, currentUser } = useDataContext();
  const [title, setTitle]           = useState(item.title || '');
  const [desc, setDesc]             = useState(item.description || '');
  const [assigneeId, setAssigneeId] = useState(item.assignee_id || '');
  const [priority, setPriority]     = useState(item.priority || 'Medium');
  const [dueDate, setDueDate]       = useState(item.expected_date || '');
  const [status, setStatus]         = useState(item.status || 'Assigned');
  const [loading, setLoading]       = useState(false);

  const cls = "bg-slate-50 border border-outline-variant rounded-xl px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary w-full";

  const safeProfiles = profiles || [];
  const assignableProfiles = (() => {
    if (currentUser?.role === 'Assignee') {
      return safeProfiles.filter(p => p.id === currentUser.id);
    }
    if (currentUser?.role === 'Manager') {
      return safeProfiles.filter(p => p.id === currentUser.id || p.manager === currentUser.name);
    }
    return safeProfiles.filter(p => p.id === currentUser?.id || p.role !== 'Admin');
  })();

  const handleSave = async (e) => {
    e?.preventDefault();
    setLoading(true);
    await onSave(item.id, { title, description: desc || null, assignee_id: assigneeId || null, priority, expected_date: dueDate || null, status, parent_id: item.parent_id || null });
    setLoading(false);
    onClose();
  };

  const leaveOnDate = leaveRequests?.find(l =>
    l.user_id === assigneeId &&
    l.status === 'Approved' &&
    dueDate >= l.from_date && dueDate <= l.to_date
  );

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[2000] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-surface-container">
          <h2 className="font-bold text-base font-headline text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[18px]">edit</span> Edit Item
          </h2>
          <button onClick={onClose}><span className="material-symbols-outlined text-on-surface-variant">close</span></button>
        </div>
        <form onSubmit={handleSave} className="p-6 flex flex-col gap-3 max-h-[70vh] overflow-y-auto">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Title *</label>
            <input required className={cls} value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Description</label>
            <textarea className={cls + " resize-none"} rows={2} value={desc} onChange={e => setDesc(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Assignee</label>
              <select className={cls} value={assigneeId} onChange={e => setAssigneeId(e.target.value)}>
                <option value="">— Unassigned —</option>
                {assignableProfiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Status</label>
              <select className={cls} value={status} onChange={e => setStatus(e.target.value)}>
                <option>Assigned</option><option>Ongoing</option><option>Completed</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Priority</label>
              <select className={cls} value={priority} onChange={e => setPriority(e.target.value)}>
                <option>Low</option><option>Medium</option><option>High</option><option>Critical</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Due Date</label>
              <input type="date" className={cls} value={dueDate} onChange={e => setDueDate(e.target.value)} />
            </div>
          </div>
          {leaveOnDate && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 p-3 rounded-xl text-xs font-semibold my-2">
              <span className="material-symbols-outlined text-[16px] text-amber-600">warning</span>
              Note: Assignee is on approved leave ({leaveOnDate.leave_type}) on this date.
            </div>
          )}
        </form>
        <div className="flex gap-3 px-6 pb-5 border-t border-surface-container pt-4">
          <button type="button" className="flex-1 py-2.5 text-sm font-bold text-on-surface-variant hover:bg-surface-container rounded-xl" onClick={onClose}>Cancel</button>
          <button onClick={handleSave} disabled={loading} className="flex-1 py-2.5 text-sm font-bold bg-primary text-white rounded-xl hover:opacity-90 flex items-center justify-center gap-2">
            <span className="material-symbols-outlined text-[16px]">save</span>{loading ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ icon, title, count, badge, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-0">
      <button onClick={() => setOpen(v => !v)} className="flex items-center gap-2 px-1 py-2 text-left group">
        <span className={`material-symbols-outlined text-[16px] transition-transform duration-200 text-on-surface-variant ${open ? 'rotate-90' : ''}`}>chevron_right</span>
        {icon && <span className="material-symbols-outlined text-[15px] text-on-surface-variant">{icon}</span>}
        <span className="text-xs font-black uppercase tracking-widest text-on-surface-variant">{title}</span>
        {count != null && (
          <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${badge ?? 'bg-surface-container text-on-surface-variant'}`}>{count}</span>
        )}
        <span className="ml-auto text-[10px] text-on-surface-variant/50 group-hover:text-on-surface-variant">
          {open ? 'collapse' : 'expand'}
        </span>
      </button>
      {open && children}
    </div>
  );
}

// ─── Upcoming tab table ───────────────────────────────────────────────────────
function WorkTable({ items, profiles, containers, workItems, currentUser, startWorkItem, completeWorkItem, updateWorkItem, deleteWorkItem, emptyLabel, expandedId, setExpandedId, onFollowUp, onViewDetail }) {
  const [editingItem, setEditingItem] = useState(null);

  const safeProfiles   = profiles   || [];
  const safeContainers = containers || [];
  const safeWorkItems  = workItems  || [];
  const showAssignee   = currentUser?.role !== 'Assignee';
  const colCount       = showAssignee ? 5 : 4;

  const getAssigneeName = (id) => safeProfiles.find(p => p.id === id)?.name ?? 'Unassigned';
  const getContainer    = (id) => safeContainers.find(c => c.id === id);

  const renderRow = (item) => {
    const isExpanded   = expandedId === item.id;
    const ds           = getDisplayStatus(item);
    const container    = item.container_id ? getContainer(item.container_id) : null;
    const assigneeName = getAssigneeName(item.assignee_id);

    return (
      <React.Fragment key={item.id}>
        <tr
          className={`transition-colors cursor-pointer ${
            isExpanded           ? 'bg-surface-container-low/60' :
            ds === 'Overdue'     ? 'bg-red-50/60 hover:bg-red-50' :
            ds === 'Not Started' ? 'bg-amber-50/40 hover:bg-amber-50/70' :
            'hover:bg-surface-container-low/40'
          }`}
          onClick={() => setExpandedId(prev => prev === item.id ? null : item.id)}
        >
          <td className="w-8 px-3 py-3">
            <span className={`material-symbols-outlined text-[18px] text-on-surface-variant block transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}>chevron_right</span>
          </td>
          <td className="px-2 py-3 max-w-[260px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-semibold text-on-surface leading-tight line-clamp-1">{item.title}</span>
              {container && (
                <span className={`text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border flex-shrink-0 ${
                  container.type === 'Project' ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}>{container.type}</span>
              )}
            </div>
          </td>
          {showAssignee && (
            <td className="px-2 py-3">
              <div className="flex items-center gap-1.5">
                <div className="w-6 h-6 rounded-full bg-surface-dim border border-outline-variant/30 flex items-center justify-center text-[9px] font-bold text-on-surface flex-shrink-0">
                  {getAvatarInitials(assigneeName)}
                </div>
                <span className="text-xs text-on-surface-variant truncate max-w-[80px]">{assigneeName.split(' ')[0]}</span>
              </div>
            </td>
          )}
          <td className="px-2 py-3">
            <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-1 rounded ${getStatusBadgeClass(ds)}`}>{ds}</span>
          </td>
          <td className="px-2 py-3 text-xs text-on-surface-variant font-medium text-right pr-4">
            {item.expected_date ? fmtDate(item.expected_date) : '—'}
          </td>
        </tr>
        {isExpanded && (
          <tr key={`exp-${item.id}`}>
            <td colSpan={colCount} className="bg-surface-container-low/30 border-b border-surface-container-high">
              <ExpandedContent
                item={item} profiles={safeProfiles} containers={safeContainers} workItems={safeWorkItems}
                currentUser={currentUser} onEdit={() => setEditingItem(item)}
                onStart={startWorkItem} onComplete={completeWorkItem} onDelete={deleteWorkItem}
                onFollowUp={onFollowUp} onViewDetail={onViewDetail}
                showActions />
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  return (
    <>
      <div className="bg-white rounded-xl shadow-sm border border-outline-variant/30 overflow-hidden">
        {/* Mobile View: Cards List */}
        <div className="block md:hidden divide-y divide-surface-container-low">
          {items.length === 0 ? (
            <div className="px-6 py-10 text-center text-on-surface-variant font-bold text-sm">
              {emptyLabel ?? 'No items.'}
            </div>
          ) : (
            items.map(item => {
              const isExpanded = expandedId === item.id;
              const ds = getDisplayStatus(item);
              const container = item.container_id ? getContainer(item.container_id) : null;
              const assigneeName = getAssigneeName(item.assignee_id);
              return (
                <div key={item.id} className="flex flex-col">
                  <div 
                    onClick={() => setExpandedId(prev => prev === item.id ? null : item.id)}
                    className={`p-4 flex flex-col gap-2 transition-colors cursor-pointer ${
                      isExpanded           ? 'bg-surface-container-low/60' :
                      ds === 'Overdue'     ? 'bg-red-50/60 hover:bg-red-50' :
                      ds === 'Not Started' ? 'bg-amber-50/40 hover:bg-amber-50/70' :
                      'hover:bg-surface-container-low/40'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <span className="text-sm font-semibold text-on-surface leading-tight break-words">{item.title}</span>
                        {container && (
                          <span className={`inline-block ml-2 text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border flex-shrink-0 ${
                            container.type === 'Project' ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          }`}>{container.title}</span>
                        )}
                      </div>
                      <span className={`material-symbols-outlined text-[18px] text-on-surface-variant transition-transform duration-150 flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}>chevron_right</span>
                    </div>

                    <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        {showAssignee && (
                          <div className="flex items-center gap-1">
                            <div className="w-5 h-5 rounded-full bg-surface-dim border border-outline-variant/30 flex items-center justify-center text-[8px] font-bold text-on-surface flex-shrink-0">
                              {getAvatarInitials(assigneeName)}
                            </div>
                            <span className="text-xs text-on-surface-variant truncate max-w-[80px]">{assigneeName.split(' ')[0]}</span>
                          </div>
                        )}
                        <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded ${getStatusBadgeClass(ds)}`}>{ds}</span>
                      </div>
                      <span className="text-xs text-on-surface-variant font-medium">
                        Due: {item.expected_date ? fmtDate(item.expected_date) : '—'}
                      </span>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-surface-container-high bg-surface-container-low/25">
                      <ExpandedContent
                        item={item} profiles={safeProfiles} containers={safeContainers} workItems={safeWorkItems}
                        currentUser={currentUser} onEdit={() => setEditingItem(item)}
                        onStart={startWorkItem} onComplete={completeWorkItem} onDelete={deleteWorkItem}
                        onFollowUp={onFollowUp} onViewDetail={onViewDetail}
                        showActions />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-lowest/80 border-b border-surface-container-high text-[10px] uppercase font-bold tracking-widest text-outline">
              <tr>
                <th className="w-8 px-3 py-3" />
                <th className="px-2 py-3 text-left">Subject</th>
                {showAssignee && <th className="px-2 py-3 text-left">Assignee</th>}
                <th className="px-2 py-3 text-left">Status</th>
                <th className="px-2 py-3 text-right pr-4">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container-low">
              {items.length === 0
                ? <tr><td colSpan={colCount} className="px-6 py-10 text-center text-on-surface-variant font-bold text-sm">{emptyLabel ?? 'No items.'}</td></tr>
                : items.map(renderRow)
              }
            </tbody>
          </table>
        </div>
      </div>
      {editingItem && (
        <EditItemModal item={editingItem} profiles={profiles} workItems={safeWorkItems} onClose={() => setEditingItem(null)}
          onSave={async (id, updates) => { await updateWorkItem(id, updates); setEditingItem(null); }} />
      )}
    </>
  );
}

// ─── Active tab: table for one status group ───────────────────────────────────
function ActiveGroupTable({ roots, profiles, containers, workItems, currentUser, startWorkItem, completeWorkItem, updateWorkItem, deleteWorkItem, showAssignee, expandedId, setExpandedId, onFollowUp, onViewDetail }) {
  const [editingItem, setEditingItem] = useState(null);
  const colCount = showAssignee ? 4 : 3;

  const renderRow = (item) => {
    const isExpanded = expandedId === item.id;
    const assigneeName = (profiles || []).find(p => p.id === item.assignee_id)?.name ?? 'Unassigned';

    return (
      <React.Fragment key={item.id}>
        <tr
          className={`cursor-pointer transition-colors ${isExpanded ? 'bg-surface-container-low/60' : 'hover:bg-surface-container-low/40'}`}
          onClick={() => setExpandedId(prev => prev === item.id ? null : item.id)}
        >
          <td className="w-8 px-3 py-3">
            <span className={`material-symbols-outlined text-[18px] text-on-surface-variant block transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}>chevron_right</span>
          </td>
          <td className="px-2 py-3 max-w-[260px]">
            <div className={`flex items-center gap-1.5`}>
              <span className={`text-sm font-semibold leading-tight line-clamp-1 text-on-surface`}>{item.title}</span>
            </div>
          </td>
          {showAssignee && (
            <td className="px-2 py-3">
              <div className="flex items-center gap-1.5">
                <div className="w-6 h-6 rounded-full bg-surface-dim border border-outline-variant/30 flex items-center justify-center text-[9px] font-bold text-on-surface flex-shrink-0">
                  {getAvatarInitials(assigneeName)}
                </div>
                <span className="text-xs text-on-surface-variant truncate max-w-[80px]">{assigneeName.split(' ')[0]}</span>
              </div>
            </td>
          )}
          <td className="px-2 py-3 text-xs text-on-surface-variant font-medium text-right pr-4">
            {item.expected_date ? fmtDate(item.expected_date) : '—'}
          </td>
        </tr>
        {isExpanded && (
          <tr key={`exp-${item.id}`}>
            <td colSpan={colCount} className="bg-surface-container-low/30 border-b border-surface-container-high">
              <ExpandedContent
                item={item} profiles={profiles || []} containers={containers || []} workItems={workItems || []}
                currentUser={currentUser} onEdit={() => setEditingItem(item)}
                onStart={startWorkItem} onComplete={completeWorkItem} onDelete={deleteWorkItem}
                onFollowUp={onFollowUp} onViewDetail={onViewDetail}
                showActions />
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  return (
    <>
      <div className="bg-white rounded-xl shadow-sm border border-outline-variant/30 overflow-hidden">
        {/* Mobile View: Cards List */}
        <div className="block md:hidden divide-y divide-surface-container-low">
          {roots.length === 0 ? (
            <div className="px-6 py-10 text-center text-on-surface-variant font-bold text-sm">
              No items.
            </div>
          ) : (
            roots.map(item => {
              const isExpanded = expandedId === item.id;
              const ds = getDisplayStatus(item);
              const assigneeName = (profiles || []).find(p => p.id === item.assignee_id)?.name ?? 'Unassigned';
              return (
                <div key={item.id} className="flex flex-col">
                  <div 
                    onClick={() => setExpandedId(prev => prev === item.id ? null : item.id)}
                    className={`p-4 flex flex-col gap-2 transition-colors cursor-pointer ${
                      isExpanded ? 'bg-surface-container-low/60' : 'hover:bg-surface-container-low/40'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-sm font-semibold text-on-surface leading-tight break-words flex-1 min-w-0">{item.title}</span>
                      <span className={`material-symbols-outlined text-[18px] text-on-surface-variant transition-transform duration-150 flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}>chevron_right</span>
                    </div>

                    <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                      {showAssignee && (
                        <div className="flex items-center gap-1">
                          <div className="w-5 h-5 rounded-full bg-surface-dim border border-outline-variant/30 flex items-center justify-center text-[8px] font-bold text-on-surface flex-shrink-0">
                            {getAvatarInitials(assigneeName)}
                          </div>
                          <span className="text-xs text-on-surface-variant truncate max-w-[80px]">{assigneeName.split(' ')[0]}</span>
                        </div>
                      )}
                      <span className="text-xs text-on-surface-variant font-medium">
                        Due: {item.expected_date ? fmtDate(item.expected_date) : '—'}
                      </span>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-surface-container-high bg-surface-container-low/25">
                      <ExpandedContent
                        item={item} profiles={profiles || []} containers={containers || []} workItems={workItems || []}
                        currentUser={currentUser} onEdit={() => setEditingItem(item)}
                        onStart={startWorkItem} onComplete={completeWorkItem} onDelete={deleteWorkItem}
                        onFollowUp={onFollowUp} onViewDetail={onViewDetail}
                        showActions />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-lowest/80 border-b border-surface-container-high text-[10px] uppercase font-bold tracking-widest text-outline">
              <tr>
                <th className="w-8 px-3 py-3" />
                <th className="px-2 py-3 text-left">Subject</th>
                {showAssignee && <th className="px-2 py-3 text-left">Assignee</th>}
                <th className="px-2 py-3 text-right pr-4">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container-low">
              {roots.map(root => renderRow(root))}
            </tbody>
          </table>
        </div>
      </div>
      {editingItem && (
        <EditItemModal item={editingItem} profiles={profiles} workItems={workItems || []} onClose={() => setEditingItem(null)}
          onSave={async (id, updates) => { await updateWorkItem(id, updates); setEditingItem(null); }} />
      )}
    </>
  );
}

function StatusGroupedView({ items, profiles, containers, workItems, currentUser, startWorkItem, completeWorkItem, updateWorkItem, deleteWorkItem, expandedId, setExpandedId, onFollowUp, onViewDetail }) {
  const showAssignee = currentUser?.role !== 'Assignee';
  const rootItems = items; // allBase already excludes subtasks
  const tableProps = { profiles, containers, workItems, currentUser, startWorkItem, completeWorkItem, updateWorkItem, deleteWorkItem, showAssignee, expandedId, setExpandedId, onFollowUp, onViewDetail };

  const STATUS_GROUPS = [
    { key: 'Overdue',     label: 'Overdue',     icon: 'warning',  badge: 'bg-red-100 text-red-700',      defaultOpen: true },
    { key: 'Not Started', label: 'Not Started', icon: 'pending',  badge: 'bg-amber-100 text-amber-700',  defaultOpen: true },
    { key: 'Assigned',    label: 'Assigned',    icon: 'person',   badge: 'bg-blue-100 text-blue-700',    defaultOpen: true },
    { key: 'Ongoing',     label: 'Ongoing',     icon: 'sync',     badge: 'bg-purple-100 text-purple-700',defaultOpen: true },
  ];

  return (
    <div className="flex flex-col gap-4">
      {rootItems.length === 0 && (
        <div className="bg-white rounded-xl border border-outline-variant/30 py-16 text-center text-on-surface-variant">
          <span className="material-symbols-outlined text-5xl mb-3 block text-outline">check_circle</span>
          <p className="font-bold">All clear for today!</p>
        </div>
      )}
      {STATUS_GROUPS.map(group => {
        const groupRoots = rootItems.filter(w => getDisplayStatus(w) === group.key);
        if (groupRoots.length === 0) return null;
        return (
          <Section key={group.key} icon={group.icon} title={group.label} count={groupRoots.length} badge={group.badge} defaultOpen={group.defaultOpen}>
            <ActiveGroupTable roots={groupRoots} {...tableProps} />
          </Section>
        );
      })}
    </div>
  );
}

// ─── History table ─────────────────────────────────────────────────────────────
function HistoryTable({ items, profiles, containers, workItems, currentUser, expandedId, setExpandedId, onFollowUp, onViewDetail }) {
  const showAssignee = currentUser?.role !== 'Assignee';
  const colCount = showAssignee ? 4 : 3;

  const renderRow = (item) => {
    const isExpanded = expandedId === item.id;
    const assigneeName = (profiles || []).find(p => p.id === item.assignee_id)?.name ?? 'Unassigned';
    const resolution = getResolutionStatus(item);
    return (
      <React.Fragment key={item.id}>
        <tr className="cursor-pointer hover:bg-surface-container-low/40 transition-colors"
          onClick={() => setExpandedId(prev => prev === item.id ? null : item.id)}>
          <td className="w-8 px-3 py-3">
            <span className={`material-symbols-outlined text-[18px] text-on-surface-variant block transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}>chevron_right</span>
          </td>
          <td className="px-2 py-3 max-w-[260px]">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-on-surface leading-tight line-clamp-1">{item.title}</span>
            </div>
          </td>
          {showAssignee && (
            <td className="px-2 py-3">
              <div className="flex items-center gap-1.5">
                <div className="w-6 h-6 rounded-full bg-surface-dim border border-outline-variant/30 flex items-center justify-center text-[9px] font-bold text-on-surface flex-shrink-0">
                  {getAvatarInitials(assigneeName)}
                </div>
                <span className="text-xs text-on-surface-variant">{assigneeName.split(' ')[0]}</span>
              </div>
            </td>
          )}
          <td className="px-2 py-3 text-right pr-4">
            <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${resolution.cls}`}>{resolution.label}</span>
          </td>
        </tr>
        {isExpanded && (
          <tr key={`exp-${item.id}`}>
            <td colSpan={colCount} className="bg-surface-container-low/30 border-b border-surface-container-high">
              <ExpandedContent
                item={item} profiles={profiles || []} containers={containers || []} workItems={workItems || []}
                currentUser={currentUser} onEdit={() => {}} onStart={() => {}} onComplete={() => {}} onDelete={() => {}}
                onFollowUp={onFollowUp} onViewDetail={onViewDetail}
                showActions={false} />
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  return (
    <>
      <div className="bg-white rounded-xl shadow-sm border border-outline-variant/30 overflow-hidden">
        {/* Mobile View: Cards List */}
        <div className="block md:hidden divide-y divide-surface-container-low">
          {items.length === 0 ? (
            <div className="px-6 py-10 text-center text-on-surface-variant font-bold text-sm">
              No completed items yet.
            </div>
          ) : (
            items.map(item => {
              const isExpanded = expandedId === item.id;
              const assigneeName = (profiles || []).find(p => p.id === item.assignee_id)?.name ?? 'Unassigned';
              const resolution = getResolutionStatus(item);
              return (
                <div key={item.id} className="flex flex-col">
                  <div 
                    onClick={() => setExpandedId(prev => prev === item.id ? null : item.id)}
                    className={`p-4 flex flex-col gap-2 transition-colors cursor-pointer ${
                      isExpanded ? 'bg-surface-container-low/60' : 'hover:bg-surface-container-low/40'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-sm font-semibold text-on-surface leading-tight break-words flex-1 min-w-0">{item.title}</span>
                      <span className={`material-symbols-outlined text-[18px] text-on-surface-variant transition-transform duration-150 flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}>chevron_right</span>
                    </div>

                    <div className="flex items-center justify-between text-xs flex-wrap gap-2">
                      {showAssignee && (
                        <div className="flex items-center gap-1">
                          <div className="w-5 h-5 rounded-full bg-surface-dim border border-outline-variant/30 flex items-center justify-center text-[8px] font-bold text-on-surface flex-shrink-0">
                            {getAvatarInitials(assigneeName)}
                          </div>
                          <span className="text-xs text-on-surface-variant truncate max-w-[80px]">{assigneeName.split(' ')[0]}</span>
                        </div>
                      )}
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${resolution.cls}`}>{resolution.label}</span>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-surface-container-high bg-surface-container-low/25">
                      <ExpandedContent
                        item={item} profiles={profiles || []} containers={containers || []} workItems={workItems || []}
                        currentUser={currentUser} onEdit={() => {}} onStart={() => {}} onComplete={() => {}} onDelete={() => {}}
                        onFollowUp={onFollowUp} onViewDetail={onViewDetail}
                        showActions={false} />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-lowest/80 border-b border-surface-container-high text-[10px] uppercase font-bold tracking-widest text-outline">
              <tr>
                <th className="w-8 px-3 py-3" />
                <th className="px-2 py-3 text-left">Subject</th>
                {showAssignee && <th className="px-2 py-3 text-left">Assignee</th>}
                <th className="px-2 py-3 text-right pr-4">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container-low">
              {items.length === 0
                ? <tr><td colSpan={colCount} className="px-6 py-10 text-center text-on-surface-variant font-bold text-sm">No completed items yet.</td></tr>
                : items.map(renderRow)
              }
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function AllTasksPage() {
  const {
    workItems, profiles, currentUser, containers,
    startWorkItem, completeWorkItem, createFollowUpTask, addWorkItem, updateWorkItem, deleteWorkItem,
  } = useDataContext();

  const [activeTab, setActiveTab]           = useState('Today');
  const [searchQuery, setSearchQuery]       = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStaff, setFilterStaff]       = useState('');
  const [filterDept, setFilterDept]         = useState('');
  const [staffGroup, setStaffGroup]         = useState('Office Staff');
  const [pendingCompleteId, setPendingCompleteId] = useState(null);
  const [historyFilter, setHistoryFilter]   = useState('');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo]   = useState('');
  const [expandedId, setExpandedId]         = useState(null);
  const [followUpTarget, setFollowUpTarget] = useState(null);
  const [showMobileSearch, setShowMobileSearch] = useState(false);

  const handleViewDetail = (item) => {
    if (!item) return;
    let targetTab = 'Today';
    if (item.status === 'Completed') {
      targetTab = 'History';
    } else {
      const today = todayStr();
      const isToday = !item.expected_date || item.expected_date <= today || item.status === 'Ongoing';
      if (isToday) {
        targetTab = 'Today';
      } else {
        targetTab = 'Upcoming';
      }
    }
    setSearchQuery('');
    setFilterPriority('');
    setFilterStaff('');
    setFilterDept('');
    setActiveTab(targetTab);
    setExpandedId(item.id);
  };

  const handleCompleteClick = (itemId) => setPendingCompleteId(itemId);
  const handleCompleteConfirm = async ({ note, tag, followUp }) => {
    if (!pendingCompleteId) return;
    await completeWorkItem(pendingCompleteId, { note, tag });
    if (followUp?.title?.trim() && followUp?.dueDate) {
      const completedItem = safeWorkItems.find(w => w.id === pendingCompleteId);
      await createFollowUpTask(pendingCompleteId, {
        title: followUp.title,
        description: followUp.description,
        dueDate: followUp.dueDate,
        assigneeId: followUp.assigneeId,
        priority: followUp.priority || 'Medium',
        linkType: 'Continuation',
        type: completedItem?.type || 'Task',
        container_id: completedItem?.container_id || null,
      });
    }
    setPendingCompleteId(null);
  };

  const safeWorkItems  = workItems  || [];
  const safeProfiles   = profiles   || [];
  const safeContainers = containers || [];

  let baseRaw = safeWorkItems.filter(w => !w.in_planning_pool);
  if (currentUser?.role === 'Assignee') {
    baseRaw = baseRaw.filter(w => w.assignee_id === currentUser.id);
  } else {
    // Admin sees filtered group plus any unassigned works
    const getTargetStaffIds = () => {
      if (staffGroup === 'Self') return new Set([currentUser?.id]);
      if (staffGroup === 'Admin') return new Set(safeProfiles.filter(p => p.role === 'Admin').map(p => p.id));
      return new Set(safeProfiles.filter(p => (p.category || 'Office Staff') === staffGroup || p.id === currentUser?.id).map(p => p.id));
    };
    const targetStaffIds = getTargetStaffIds();
    baseRaw = baseRaw.filter(w => !w.assignee_id || targetStaffIds.has(w.assignee_id));
  }

  const allBase = baseRaw.filter(w => isLowestLevelActionableUnit(w, safeWorkItems));

  const deptList = ['All Departments', ...new Set(safeProfiles.filter(p => (p.category || 'Office Staff') === staffGroup || staffGroup === 'Admin').map(p => p.department).filter(Boolean))];
  const staffListForFilter = safeProfiles.filter(p => ((p.category || 'Office Staff') === staffGroup || staffGroup === 'Admin' || (staffGroup === 'Self' && p.id === currentUser?.id)) && (!filterDept || filterDept === 'All Departments' || p.department === filterDept));

  const applyFilters = (items) => {
    let r = items;
    if (searchQuery)    r = r.filter(w => w.title.toLowerCase().includes(searchQuery.toLowerCase()));
    if (filterPriority) r = r.filter(w => w.priority === filterPriority);
    if (filterStaff)    r = r.filter(w => w.assignee_id === filterStaff);
    else if (filterDept && filterDept !== 'All Departments') {
      const ids = new Set(safeProfiles.filter(p => p.department === filterDept).map(p => p.id));
      r = r.filter(w => ids.has(w.assignee_id));
    }
    return r;
  };

  const today    = todayStr();
  const tomorrow = offsetDate(1);

  const todayItems = applyFilters(allBase.filter(w => {
    if (w.status === 'Completed') return false;
    if (w.status === 'Ongoing')   return true;
    if (!w.expected_date)         return true;  // no date → Assigned group
    return w.expected_date <= today;
  }));

  const tomorrowItems = sortByStatus(applyFilters(allBase.filter(w => {
    if (w.status === 'Completed') return false;
    if (w.status === 'Ongoing')   return false;
    return w.expected_date === tomorrow;
  })));

  const mkUpcoming = (minOffset, maxOffset) => sortByStatus(applyFilters(allBase.filter(w => {
    if (w.status === 'Completed') return false;
    if (w.status === 'Ongoing')   return false;
    if (!w.expected_date)         return minOffset > 100;
    const diff = Math.round((new Date(w.expected_date) - new Date(today)) / 86400000);
    return diff >= minOffset && diff <= maxOffset;
  })));

  const laterItems = sortByStatus(applyFilters(allBase.filter(w => {
    if (w.status === 'Completed') return false;
    if (w.status === 'Ongoing')   return false;
    if (!w.expected_date)         return w.status === 'Assigned';
    const diff = Math.round((new Date(w.expected_date) - new Date(today)) / 86400000);
    return diff > 7;
  })));

  const next3Days = mkUpcoming(2, 4);
  const thisWeek  = mkUpcoming(5, 7);
  const historyAll = sortByStatus(applyFilters(allBase.filter(w => w.status === 'Completed')));

  // History section splits
  const yest       = offsetDate(-1);
  const weekMon    = weekMondayStr();
  const historyToday     = historyAll.filter(w => getCompletedDate(w) === today);
  const historyYesterday = historyAll.filter(w => getCompletedDate(w) === yest);
  const historyThisWeek  = historyAll.filter(w => { const cd = getCompletedDate(w); return cd >= weekMon && cd !== today && cd !== yest; });
  const historyOld       = historyAll.filter(w => { const cd = getCompletedDate(w); return cd !== today && cd !== yest && (!cd || cd < weekMon); });

  // History date filter
  const historyFiltered = (() => {
    if (!historyFilter) return historyAll;
    const monthStart = today.substring(0, 7) + '-01';
    return historyAll.filter(w => {
      const cd = getCompletedDate(w);
      if (historyFilter === 'today')  return cd === today;
      if (historyFilter === 'week')   return cd >= weekMon && cd <= today;
      if (historyFilter === 'month')  return cd >= monthStart && cd <= today;
      if (historyFilter === 'custom') return (!historyDateFrom || cd >= historyDateFrom) && (!historyDateTo || cd <= historyDateTo);
      return true;
    });
  })();

  const historyItems   = historyAll;
  const upcomingCount  = tomorrowItems.length + next3Days.length + thisWeek.length + laterItems.length;

  const handleAddSubtask = async (parentItem, { title, date, assigneeId, estimatedHours }) => {
    await addWorkItem({
      title,
      expected_date: date || null,
      assignee_id: assigneeId || parentItem.assignee_id || null,
      status: 'Assigned',
      type: 'Subtask',
      parent_id: parentItem.id,
      ...(estimatedHours ? { estimated_hours: parseFloat(estimatedHours) } : {}),
    });
    if (date && !parentItem.expected_date) {
      await updateWorkItem(parentItem.id, { expected_date: date });
    }
    // Clear parent's own estimated_hours when a subtask with hours is added — parent time = sum of subs
    if (estimatedHours && parentItem.estimated_hours) {
      await updateWorkItem(parentItem.id, { estimated_hours: null });
    }
  };

  const sharedProps = {
    profiles: safeProfiles,
    containers: safeContainers,
    workItems: safeWorkItems,
    currentUser,
    startWorkItem,
    completeWorkItem: handleCompleteClick,
    updateWorkItem,
    deleteWorkItem,
    onAddSubtask: handleAddSubtask,
    expandedId,
    setExpandedId,
    onFollowUp: currentUser?.role === 'Admin' ? (item) => setFollowUpTarget(item) : undefined,
    onViewDetail: handleViewDetail
  };

  const TAB_CFG = [
    { key: 'Today',    label: 'Today',    count: todayItems.length,   badge: todayItems.some(w => getDisplayStatus(w) === 'Overdue') ? 'bg-red-100 text-red-700' : 'bg-primary-container text-on-primary-container' },
    { key: 'Upcoming', label: 'Upcoming', count: upcomingCount,       badge: 'bg-blue-100 text-blue-700' },
    { key: 'History',  label: 'History',  count: historyItems.length, badge: 'bg-green-100 text-green-700' },
  ];

  return (
    <div className="flex flex-col gap-5 w-full max-w-full md:max-w-[1400px] mx-auto pb-12 animate-fade-in">

      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-on-surface tracking-tight font-headline">Works</h1>
          <p className="text-sm text-on-surface-variant mt-0.5">Daily work tracker — sorted by urgency & deadline</p>
        </div>
        {currentUser?.role === 'Admin' && (
          <div className="flex bg-surface-container rounded-xl p-1 gap-0.5 w-full md:w-auto">
            <button onClick={() => { setStaffGroup('Office Staff'); setFilterStaff(''); setFilterDept(''); }} className={`flex-1 md:flex-none px-6 py-2 text-sm font-bold rounded-lg transition-all ${staffGroup === 'Office Staff' ? 'bg-white shadow-sm text-on-surface' : 'text-on-surface-variant hover:text-on-surface'}`}>
              Office Staff
            </button>
            <button onClick={() => { setStaffGroup('Institution'); setFilterStaff(''); setFilterDept(''); }} className={`flex-1 md:flex-none px-6 py-2 text-sm font-bold rounded-lg transition-all ${staffGroup === 'Institution' ? 'bg-white shadow-sm text-on-surface' : 'text-on-surface-variant hover:text-on-surface'}`}>
              Institution
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex bg-surface-container rounded-xl p-1 gap-0.5">
            {TAB_CFG.map(tab => (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-bold rounded-lg transition-all whitespace-nowrap ${
                  activeTab === tab.key ? 'bg-white shadow-sm text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
                }`}>
                {tab.label}
                {tab.count > 0 && (
                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${activeTab === tab.key ? tab.badge : 'bg-surface-container-high text-on-surface-variant'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative hidden md:block">
              <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[15px]">search</span>
              <input type="text" placeholder="Search…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                className="bg-white border border-outline-variant/40 rounded-full pl-8 pr-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary/30 w-32 md:w-44 transition-all" />
            </div>
            <button
              onClick={() => setShowMobileSearch(!showMobileSearch)}
              className={`block md:hidden p-1.5 rounded-full border transition-all ${
                showMobileSearch 
                  ? 'bg-primary/10 border-primary text-primary shadow-sm' 
                  : 'bg-white border-outline-variant/30 text-on-surface-variant hover:bg-surface-container'
              }`}
              title="Search"
            >
              <span className="material-symbols-outlined text-[18px]">search</span>
            </button>
            <div className="relative hidden sm:block">
              <select value={filterPriority} onChange={e => setFilterPriority(e.target.value)}
                className="appearance-none bg-white border border-outline-variant/40 rounded-full px-3 py-1.5 pr-7 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
                <option value="">Priority</option>
                <option>Critical</option><option>High</option><option>Medium</option><option>Low</option>
              </select>
              <span className="material-symbols-outlined absolute right-1.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none text-[15px]">arrow_drop_down</span>
            </div>
          </div>
        </div>
        {currentUser?.role === 'Admin' && (
          <div className="flex items-center gap-2 flex-wrap">
            <FilterBar showDateFilter={false} />
            <div className="relative">
              <select value={filterDept} onChange={e => { setFilterDept(e.target.value); setFilterStaff(''); }}
                className="appearance-none bg-white border border-outline-variant/40 rounded-full px-3 py-1.5 pr-7 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
                {deptList.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
              <span className="material-symbols-outlined absolute right-1.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none text-[15px]">arrow_drop_down</span>
            </div>
            <div className="relative">
              <select value={filterStaff} onChange={e => setFilterStaff(e.target.value)}
                className="appearance-none bg-white border border-outline-variant/40 rounded-full px-3 py-1.5 pr-7 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer">
                <option value="">All Staff</option>
                {staffListForFilter.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <span className="material-symbols-outlined absolute right-1.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none text-[15px]">arrow_drop_down</span>
            </div>
          </div>
        )}
      </div>

      {showMobileSearch && (
        <div className="block md:hidden relative w-full mb-2 animate-fade-in">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[16px]">search</span>
          <input 
            type="text" 
            placeholder="Search works..." 
            value={searchQuery} 
            onChange={e => setSearchQuery(e.target.value)}
            className="bg-white border border-outline-variant rounded-xl pl-9 pr-8 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30 w-full"
            autoFocus
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          )}
        </div>
      )}

      {activeTab === 'Today' && (
        <StatusGroupedView items={todayItems} {...sharedProps} />
      )}

      {activeTab === 'Upcoming' && (
        <div className="flex flex-col gap-5">
          <Section icon="event_upcoming" title="Tomorrow" count={tomorrowItems.length} badge="bg-blue-100 text-blue-700" defaultOpen>
            <WorkTable items={tomorrowItems} {...sharedProps} emptyLabel="Nothing due tomorrow." />
          </Section>
          {next3Days.length > 0 && (
            <Section icon="looks_3" title="Next 3 Days" count={next3Days.length} badge="bg-indigo-100 text-indigo-700" defaultOpen>
              <WorkTable items={next3Days} {...sharedProps} emptyLabel="Nothing in the next 3 days." />
            </Section>
          )}
          {thisWeek.length > 0 && (
            <Section icon="view_week" title="This Week" count={thisWeek.length} badge="bg-primary-container text-on-primary-container" defaultOpen>
              <WorkTable items={thisWeek} {...sharedProps} emptyLabel="Nothing else this week." />
            </Section>
          )}
          {laterItems.length > 0 && (
            <Section icon="schedule" title="Later" count={laterItems.length} badge="bg-surface-container text-on-surface-variant" defaultOpen={false}>
              <WorkTable items={laterItems} {...sharedProps} emptyLabel="Nothing scheduled later." />
            </Section>
          )}
          {upcomingCount === 0 && (
            <div className="bg-white rounded-xl border border-outline-variant/30 py-16 text-center text-on-surface-variant">
              <span className="material-symbols-outlined text-5xl mb-3 block text-outline">date_range</span>
              <p className="font-bold">No upcoming work scheduled.</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'History' && (
        <div className="flex flex-col gap-4">
          {/* History date filter */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex bg-surface-container rounded-xl p-1 gap-0.5">
              {[['', 'All'], ['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['custom', 'Custom']].map(([val, label]) => (
                <button key={val} onClick={() => { setHistoryFilter(val); if (val !== 'custom') { setHistoryDateFrom(''); setHistoryDateTo(''); } }}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${historyFilter === val ? 'bg-white shadow-sm text-on-surface' : 'text-on-surface-variant hover:text-on-surface'}`}>
                  {label}
                </button>
              ))}
            </div>
            {historyFilter === 'custom' && (
              <div className="flex items-center gap-2">
                <input type="date" value={historyDateFrom} onChange={e => setHistoryDateFrom(e.target.value)}
                  className="bg-white border border-outline-variant/40 rounded-full px-3 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/30" />
                <span className="text-xs text-on-surface-variant font-bold">→</span>
                <input type="date" value={historyDateTo} onChange={e => setHistoryDateTo(e.target.value)}
                  className="bg-white border border-outline-variant/40 rounded-full px-3 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/30" />
              </div>
            )}
          </div>

          {/* When filter active: flat list */}
          {historyFilter ? (
            <HistoryTable items={historyFiltered} {...sharedProps} createFollowUpTask={createFollowUpTask} />
          ) : (
            /* Sectioned: Today / Yesterday / This Week / Old */
            <div className="flex flex-col gap-5">
              {historyToday.length > 0 && (
                <Section icon="today" title="Today" count={historyToday.length} badge="bg-green-100 text-green-700" defaultOpen>
                  <HistoryTable items={historyToday} {...sharedProps} createFollowUpTask={createFollowUpTask} />
                </Section>
              )}
              {historyYesterday.length > 0 && (
                <Section icon="history" title="Yesterday" count={historyYesterday.length} badge="bg-blue-100 text-blue-700" defaultOpen>
                  <HistoryTable items={historyYesterday} {...sharedProps} createFollowUpTask={createFollowUpTask} />
                </Section>
              )}
              {historyThisWeek.length > 0 && (
                <Section icon="view_week" title="This Week" count={historyThisWeek.length} badge="bg-primary-container text-on-primary-container" defaultOpen>
                  <HistoryTable items={historyThisWeek} {...sharedProps} createFollowUpTask={createFollowUpTask} />
                </Section>
              )}
              {historyOld.length > 0 && (
                <Section icon="schedule" title="Older" count={historyOld.length} badge="bg-surface-container text-on-surface-variant" defaultOpen={false}>
                  <HistoryTable items={historyOld} {...sharedProps} createFollowUpTask={createFollowUpTask} />
                </Section>
              )}
              {historyAll.length === 0 && (
                <div className="bg-white rounded-xl border border-outline-variant/30 py-16 text-center text-on-surface-variant">
                  <span className="material-symbols-outlined text-5xl mb-3 block text-outline">history</span>
                  <p className="font-bold">No completed items yet.</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {pendingCompleteId && (
        <CompletionPanel
          item={safeWorkItems.find(w => w.id === pendingCompleteId)}
          profiles={safeProfiles}
          currentUser={currentUser}
          onConfirm={handleCompleteConfirm}
          onCancel={() => setPendingCompleteId(null)}
        />
      )}

      {followUpTarget && (
        <FollowUpModal
          completedItem={followUpTarget}
          profiles={safeProfiles}
          currentUser={currentUser}
          onCancel={() => setFollowUpTarget(null)}
          onConfirm={async (data) => {
            await createFollowUpTask(followUpTarget.id, data);
            setExpandedId(null);
            setFollowUpTarget(null);
          }}
        />
      )}

    </div>
  );
}
