import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Edit3, ExternalLink, Eye, EyeOff, FileText, Globe, GraduationCap, Image as ImageIcon, Save, ShieldAlert, Sparkles, Star, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadAdminFile, uploadAdminFileWithMeta, validateAdminUploadFile } from './adminHelpers';
import { AdminSectionSaveBar } from './AdminSectionSaveBar';
import { apiFetch } from '../../lib/authFetch';
import { normalizeExternalUrl } from '../../lib/url';
import { ACTIVITY_TYPE_LABELS, CertificateView } from '../../components/CertificateView';

interface LinkedEntities {
  news: { id: number; title_ar: string }[];
  projects: { id: number; title_ar: string }[];
  events: { id: number; title_ar: string }[];
}

export const AdminMediaLibraryTab: React.FC = () => {
  const { refreshBootstrap } = useApp();
  const [media, setMedia] = useState<{ albums: any[]; items: any[]; entities: LinkedEntities }>({
    albums: [],
    items: [],
    entities: { news: [], projects: [], events: [] }
  });
  const [library, setLibrary] = useState<any[]>([]);
  const [albumForm, setAlbumForm] = useState({ title_ar: '', category: 'events', description_ar: '' });
  const [editingAlbum, setEditingAlbum] = useState<any | null>(null);
  const [mediaForm, setMediaForm] = useState({
    album_id: '',
    media_type: 'image',
    title_ar: '',
    caption_ar: '',
    alt_text: '',
    url: '',
    event_date: '',
    entity_type: 'none',
    entity_id: ''
  });
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [libForm, setLibForm] = useState({ title_ar: '', category: 'pdf_guide', description_ar: '', file_url: '', external_url: '' });
  const [editingLib, setEditingLib] = useState<any | null>(null);
  const [notice, setNotice] = useState('');

  const load = async () => {
    const [m, l] = await Promise.all([
      apiFetch('/api/admin/media').then((r) => r.json()),
      apiFetch('/api/admin/library').then((r) => r.json())
    ]);
    setMedia({
      albums: m.albums || [],
      items: m.items || [],
      entities: m.entities || { news: [], projects: [], events: [] }
    });
    setLibrary(Array.isArray(l) ? l : []);
  };
  useEffect(() => { load(); }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  };

  const getTargetOptions = (entityType: string) => {
    if (entityType === 'news') return media.entities.news || [];
    if (entityType === 'project') return media.entities.projects || [];
    if (entityType === 'event') return media.entities.events || [];
    return [];
  };

  const getLinkedLabel = (entityType?: string, entityId?: number | null) => {
    if (!entityType || entityType === 'none' || !entityId) return '';
    const list = getTargetOptions(entityType);
    const found = list.find((x) => Number(x.id) === Number(entityId));
    const typeName = entityType === 'news' ? 'خبر' : entityType === 'project' ? 'مبادرة/مشروع' : 'فعالية';
    return found ? `${typeName}: ${found.title_ar}` : `${typeName} #${entityId}`;
  };

  const setAsMainCover = async (item: any) => {
    const res = await apiFetch(`/api/admin/gallery/${item.id}/set-cover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entity_type: item.entity_type,
        entity_id: item.entity_id
      })
    });
    if (res.ok) {
      flashNotice('تم تعيين الصورة كصورة رئيسية وحفظها بنجاح ✓');
      load();
      refreshBootstrap();
    }
  };

  return (
    <div className="space-y-8">
      <AdminSectionSaveBar
        sectionName="المعرض والمكتبة الرقمية"
        notice={notice}
        saveLabel="حفظ وتحديث المعرض والمكتبة"
        onSave={async () => {
          await load();
          await refreshBootstrap();
          flashNotice('تم حفظ كافة التغييرات وتحديث المعرض والمكتبة الرقمية ✓');
        }}
      />

      {/* Albums & Unified Media Manager */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-950 font-display flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-blue-700" />
              <span>إدارة صور الأخبار والمبادرات وألبومات المعرض</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              ارفع صورًا من الهاتف أو الكمبيوتر، عدّل النصوص البديلة والوصف والألبومات، واربط الصورة بأي خبر أو مبادرة أو فعالية.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/albums', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(albumForm) });
              setAlbumForm({ title_ar: '', category: 'events', description_ar: '' });
              flashNotice('تم إنشاء وحفظ الألبوم ✓');
              load();
            }}
            className="lg:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <p className="font-bold text-slate-900">إنشاء ألبوم جديد</p>
            <input required placeholder="اسم الألبوم" value={albumForm.title_ar} onChange={(e) => setAlbumForm({ ...albumForm, title_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
            <select value={albumForm.category} onChange={(e) => setAlbumForm({ ...albumForm, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="events">صور الفعاليات</option>
              <option value="workshops">صور الورش</option>
              <option value="participation">صور المشاركات</option>
            </select>
            <input placeholder="وصف مختصر (اختياري)" value={albumForm.description_ar} onChange={(e) => setAlbumForm({ ...albumForm, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
            <button type="submit" className="w-full px-4 py-2 bg-slate-900 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> حفظ وإنشاء ألبوم
            </button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/admin/gallery', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...mediaForm,
                  album_id: mediaForm.album_id ? Number(mediaForm.album_id) : null,
                  entity_id: mediaForm.entity_id ? Number(mediaForm.entity_id) : null
                })
              });
              setMediaForm({
                album_id: '',
                media_type: 'image',
                title_ar: '',
                caption_ar: '',
                alt_text: '',
                url: '',
                event_date: '',
                entity_type: 'none',
                entity_id: ''
              });
              flashNotice('تم حفظ وإضافة الوسائط إلى قاعدة البيانات ✓');
              load();
            }}
            className="lg:col-span-8 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <p className="font-bold text-slate-900">رفع صورة أو فيديو جديد وربطه بمحتوى المنصة</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input required placeholder="عنوان الصورة / الفيديو *" value={mediaForm.title_ar} onChange={(e) => setMediaForm({ ...mediaForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <input placeholder="النص البديل (Alt Text لمحركات البحث)" value={mediaForm.alt_text} onChange={(e) => setMediaForm({ ...mediaForm, alt_text: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <input placeholder="توضيح أو وصف قصير للصورة" value={mediaForm.caption_ar} onChange={(e) => setMediaForm({ ...mediaForm, caption_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={mediaForm.album_id} onChange={(e) => setMediaForm({ ...mediaForm, album_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="">-- الألبوم (اختياري) --</option>
                {media.albums.map((a) => <option key={a.id} value={a.id}>{a.title_ar}</option>)}
              </select>
              <select
                value={mediaForm.entity_type}
                onChange={(e) => setMediaForm({ ...mediaForm, entity_type: e.target.value, entity_id: '' })}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="none">غير مرتبط بمحتوى محدد</option>
                <option value="news">ربط بخبر</option>
                <option value="project">ربط بمبادرة / مشروع</option>
                <option value="event">ربط بفعالية / نشاط</option>
              </select>
              {mediaForm.entity_type !== 'none' ? (
                <select value={mediaForm.entity_id} onChange={(e) => setMediaForm({ ...mediaForm, entity_id: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="">-- اختر العنصر --</option>
                  {getTargetOptions(mediaForm.entity_type).map((opt) => (
                    <option key={opt.id} value={opt.id}>{opt.title_ar}</option>
                  ))}
                </select>
              ) : (
                <input type="date" value={mediaForm.event_date} onChange={(e) => setMediaForm({ ...mediaForm, event_date: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select value={mediaForm.media_type} onChange={(e) => setMediaForm({ ...mediaForm, media_type: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="image">صورة</option>
                <option value="video">فيديو</option>
              </select>
              <label className="flex items-center justify-center gap-1.5 border border-dashed border-blue-400 rounded-lg bg-white cursor-pointer py-2 px-3 hover:bg-blue-50">
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                <span className="font-semibold text-blue-800">{mediaForm.url ? 'تم رفع الملف ✓' : 'رفع من الهاتف / الكمبيوتر'}</span>
                <input type="file" accept="image/*,video/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setMediaForm({ ...mediaForm, url: await uploadAdminFile(f, 'media') }); }} />
              </label>
              <input required placeholder="أو أدخل رابط الصورة / الفيديو مباشرة" value={mediaForm.url} onChange={(e) => setMediaForm({ ...mediaForm, url: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
            </div>

            <button type="submit" disabled={!mediaForm.url} className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50">
              <Save className="w-3.5 h-3.5" /> حفظ وإضافة للمعرض
            </button>
          </form>
        </div>

        {/* Albums List (Edit / Delete) */}
        {media.albums.length > 0 && (
          <div className="space-y-2 text-xs">
            <p className="font-bold text-slate-900">الألبومات الحالية ({media.albums.length})</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {media.albums.map((alb) => (
                <div key={alb.id} className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{alb.title_ar}</p>
                    <p className="text-[11px] text-slate-500">{alb.category}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingAlbum({ ...alb })}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 bg-white rounded-md font-semibold text-blue-700 hover:border-blue-400"
                    >
                      <Edit3 className="w-3 h-3" /> تعديل
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/albums/${alb.id}`, { method: 'DELETE' });
                        flashNotice('تم حذف الألبوم وحفظ التغييرات ✓');
                        load();
                      }}
                      className="p-1 text-red-600 hover:bg-red-50 rounded"
                      title="حذف الألبوم"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Edit Album Inline Card */}
        {editingAlbum && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-950">تعديل بيانات الألبوم: {editingAlbum.title_ar}</h4>
              <button type="button" onClick={() => setEditingAlbum(null)}><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input value={editingAlbum.title_ar || ''} onChange={(e) => setEditingAlbum({ ...editingAlbum, title_ar: e.target.value })} placeholder="اسم الألبوم" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
              <select value={editingAlbum.category || 'events'} onChange={(e) => setEditingAlbum({ ...editingAlbum, category: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="events">صور الفعاليات</option>
                <option value="workshops">صور الورش</option>
                <option value="participation">صور المشاركات</option>
              </select>
              <input value={editingAlbum.description_ar || ''} onChange={(e) => setEditingAlbum({ ...editingAlbum, description_ar: e.target.value })} placeholder="وصف الألبوم" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
            </div>
            <button
              type="button"
              onClick={async () => {
                await apiFetch(`/api/admin/albums/${editingAlbum.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(editingAlbum)
                });
                setEditingAlbum(null);
                flashNotice('تم حفظ تعديلات الألبوم بنجاح ✓');
                load();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg font-semibold"
            >
              <Save className="w-3.5 h-3.5" /> حفظ تعديلات الألبوم
            </button>
          </div>
        )}

        {/* Media Edit Modal */}
        {editingItem && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-950">تعديل واستبدال الصورة: {editingItem.title_ar}</h4>
              <button type="button" onClick={() => setEditingItem(null)} className="text-slate-500 hover:text-slate-900"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-3 space-y-2">
                <img src={editingItem.url} alt={editingItem.alt_text || editingItem.title_ar} className="w-full h-32 object-cover rounded-xl border border-slate-200 bg-white" />
                <label className="flex items-center justify-center gap-1.5 border border-dashed border-blue-400 rounded-lg bg-white cursor-pointer py-2 font-semibold text-blue-800">
                  <Upload className="w-3.5 h-3.5" />
                  <span>استبدال الصورة الحالية</span>
                  <input type="file" accept="image/*,video/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setEditingItem({ ...editingItem, url: await uploadAdminFile(f, 'media') }); }} />
                </label>
              </div>
              <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input value={editingItem.title_ar || ''} onChange={(e) => setEditingItem({ ...editingItem, title_ar: e.target.value })} placeholder="العنوان" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                <input value={editingItem.alt_text || ''} onChange={(e) => setEditingItem({ ...editingItem, alt_text: e.target.value })} placeholder="النص البديل (Alt Text)" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                <input value={editingItem.caption_ar || ''} onChange={(e) => setEditingItem({ ...editingItem, caption_ar: e.target.value })} placeholder="الوصف / التوضيح" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                <input value={editingItem.url || ''} onChange={(e) => setEditingItem({ ...editingItem, url: e.target.value })} placeholder="رابط الصورة المباشر" className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                <select
                  value={editingItem.entity_type || 'none'}
                  onChange={(e) => setEditingItem({ ...editingItem, entity_type: e.target.value, entity_id: '' })}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="none">غير مرتبط بمحتوى محدد</option>
                  <option value="news">ربط بخبر</option>
                  <option value="project">ربط بمبادرة / مشروع</option>
                  <option value="event">ربط بفعالية / نشاط</option>
                </select>
                {editingItem.entity_type && editingItem.entity_type !== 'none' && (
                  <select
                    value={editingItem.entity_id || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, entity_id: e.target.value })}
                    className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- اختر العنصر المرتبط --</option>
                    {getTargetOptions(editingItem.entity_type).map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.title_ar}</option>
                    ))}
                  </select>
                )}
                <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/gallery/${editingItem.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          title_ar: editingItem.title_ar,
                          caption_ar: editingItem.caption_ar,
                          alt_text: editingItem.alt_text,
                          url: editingItem.url,
                          thumbnail_url: editingItem.url,
                          entity_type: editingItem.entity_type || 'none',
                          entity_id: editingItem.entity_id ? Number(editingItem.entity_id) : null
                        })
                      });
                      setEditingItem(null);
                      flashNotice('تم حفظ وتحديث بيانات الصورة ✓');
                      load();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" /> حفظ التعديلات
                  </button>
                  {editingItem.entity_type && editingItem.entity_type !== 'none' && editingItem.entity_id && (
                    <button
                      type="button"
                      onClick={() => setAsMainCover(editingItem)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 text-white rounded-lg font-semibold"
                    >
                      <Star className="w-3.5 h-3.5" /> تعيين كصورة رئيسية للعنصر المرتبط
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Media Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          {media.items.map((item) => {
            const linkedLabel = getLinkedLabel(item.entity_type, item.entity_id);
            return (
              <div key={item.id} className="border border-slate-200 rounded-xl overflow-hidden text-xs bg-white flex flex-col justify-between">
                <div>
                  <img src={item.thumbnail_url || item.url} alt={item.alt_text || item.title_ar} className="w-full h-32 object-cover bg-slate-100" />
                  <div className="p-3 space-y-1">
                    <p className="font-bold text-slate-900 truncate">{item.title_ar}</p>
                    {item.caption_ar && <p className="text-[11px] text-slate-500 line-clamp-1">{item.caption_ar}</p>}
                    {item.alt_text && <p className="text-[10px] text-slate-400 truncate">ALT: {item.alt_text}</p>}
                    {linkedLabel && (
                      <p className="text-[11px] font-semibold text-blue-700 truncate pt-0.5">{linkedLabel}</p>
                    )}
                  </div>
                </div>
                <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingItem({ ...item })}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 bg-white rounded-md font-semibold text-slate-700 hover:border-blue-400"
                    >
                      <Edit3 className="w-3 h-3" /> تعديل
                    </button>
                    {item.entity_type && item.entity_type !== 'none' && item.entity_id && (
                      <button
                        type="button"
                        onClick={() => setAsMainCover(item)}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 border border-amber-300 text-amber-800 rounded-md font-semibold"
                        title="تعيين كصورة رئيسية"
                      >
                        <Star className="w-3 h-3" /> رئيسية
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/gallery/${item.id}`, { method: 'DELETE' });
                      flashNotice('تم حذف العنصر وحفظ التغييرات ✓');
                      load();
                    }}
                    className="text-red-600 p-1 hover:bg-red-50 rounded"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Digital Library */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-950 font-display">إدارة المكتبة الرقمية ({library.length})</h3>
          <button
            type="button"
            onClick={async () => {
              await load();
              flashNotice('تم حفظ بيانات المكتبة الرقمية بنجاح ✓');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold"
          >
            <Save className="w-3.5 h-3.5" /> حفظ المكتبة
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiFetch('/api/admin/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(libForm) });
            setLibForm({ title_ar: '', category: 'pdf_guide', description_ar: '', file_url: '', external_url: '' });
            flashNotice('تم حفظ وإضافة العنصر إلى المكتبة الرقمية ✓');
            load();
          }}
          className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
        >
          <input required placeholder="عنوان الملف / الدليل" value={libForm.title_ar} onChange={(e) => setLibForm({ ...libForm, title_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
          <select value={libForm.category} onChange={(e) => setLibForm({ ...libForm, category: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="pdf_guide">ملفات PDF</option>
            <option value="awareness_kit">أدلة توعوية</option>
            <option value="training_material">مواد تدريبية</option>
            <option value="ebook">كتب إلكترونية</option>
            <option value="useful_link">روابط مفيدة</option>
            <option value="educational_video">فيديوهات تعليمية</option>
            <option value="security_tool">أدوات الأمن الرقمي</option>
          </select>
          <input placeholder="رابط خارجي (اختياري)" value={libForm.external_url} onChange={(e) => setLibForm({ ...libForm, external_url: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white" />
          <label className="flex items-center justify-center gap-1.5 border border-dashed border-slate-300 rounded-lg bg-white cursor-pointer py-2">
            <Upload className="w-3.5 h-3.5 text-blue-700" />
            <span>{libForm.file_url ? 'تم رفع PDF ✓' : 'رفع ملف PDF'}</span>
            <input type="file" accept=".pdf" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setLibForm({ ...libForm, file_url: await uploadAdminFile(f, 'documents') }); }} />
          </label>
          <textarea rows={2} placeholder="وصف مختصر" value={libForm.description_ar} onChange={(e) => setLibForm({ ...libForm, description_ar: e.target.value })} className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white" />
          <button type="submit" className="sm:col-span-2 py-2 bg-blue-700 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1.5">
            <Save className="w-3.5 h-3.5" /> حفظ وإضافة للمكتبة
          </button>
        </form>

        <div className="divide-y divide-slate-100 text-xs">
          {library.map((item) => (
            <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">{item.title_ar}</p>
                <p className="text-slate-500">{item.category} · {item.downloads_count} تحميل</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingLib({ ...item, is_published: item.is_published !== 0 })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded-md font-semibold text-blue-700 hover:border-blue-400"
                >
                  <Edit3 className="w-3 h-3" /> تعديل
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/library/${item.id}`, { method: 'DELETE' });
                    flashNotice('تم حذف العنصر من المكتبة وحفظ التغييرات ✓');
                    load();
                  }}
                  className="text-red-600 p-1 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Edit Digital Library Modal */}
        {editingLib && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-950 font-display">تعديل عنصر المكتبة الرقمية</h3>
                <button type="button" onClick={() => setEditingLib(null)}><X className="w-5 h-5 text-slate-400" /></button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch(`/api/admin/library/${editingLib.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(editingLib)
                  });
                  setEditingLib(null);
                  flashNotice('تم حفظ تعديلات المكتبة الرقمية ✓');
                  load();
                }}
                className="space-y-3"
              >
                <input required placeholder="عنوان الملف / الدليل" value={editingLib.title_ar || ''} onChange={(e) => setEditingLib({ ...editingLib, title_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                <select value={editingLib.category || 'pdf_guide'} onChange={(e) => setEditingLib({ ...editingLib, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="pdf_guide">ملفات PDF</option>
                  <option value="awareness_kit">أدلة توعوية</option>
                  <option value="training_material">مواد تدريبية</option>
                  <option value="ebook">كتب إلكترونية</option>
                  <option value="useful_link">روابط مفيدة</option>
                  <option value="educational_video">فيديوهات تعليمية</option>
                  <option value="security_tool">أدوات الأمن الرقمي</option>
                </select>
                <input placeholder="رابط خارجي" value={editingLib.external_url || ''} onChange={(e) => setEditingLib({ ...editingLib, external_url: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                <label className="flex items-center justify-center gap-1.5 border border-dashed border-slate-300 rounded-lg cursor-pointer py-2">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  <span>{editingLib.file_url ? 'استبدال ملف PDF ✓' : 'رفع ملف PDF'}</span>
                  <input type="file" accept=".pdf" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setEditingLib({ ...editingLib, file_url: await uploadAdminFile(f, 'documents') }); }} />
                </label>
                <textarea rows={2} placeholder="الوصف" value={editingLib.description_ar || ''} onChange={(e) => setEditingLib({ ...editingLib, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={Boolean(editingLib.is_published)} onChange={(e) => setEditingLib({ ...editingLib, is_published: e.target.checked })} />
                  <span>منشور للجمهور</span>
                </label>
                <button type="submit" className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                  <Save className="w-4 h-4" /> حفظ التعديلات
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const CERT_STYLE_OPTIONS = [
  { id: 'official_navy', label: 'كحلي وسماوي رسمي', primary: '#0A192F', accent: '#06B6D4' },
  { id: 'cyber_cyan', label: 'أزرق سيبراني تقني', primary: '#0F172A', accent: '#0284C7' },
  { id: 'royal_gold', label: 'ملكي ذهبي فاخر', primary: '#451A03', accent: '#D97706' },
  { id: 'emerald_honor', label: 'زمردي تقديري', primary: '#064E3B', accent: '#10B981' }
];

export const AdminCertificatesTab: React.FC = () => {
  const [certs, setCerts] = useState<any[]>([]);
  const [options, setOptions] = useState<{ members: any[]; trainings: any[]; events: any[] }>({
    members: [],
    trainings: [],
    events: []
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'hidden' | 'suspended'>('all');
  const [recipientMode, setRecipientMode] = useState<'members' | 'program' | 'manual'>('members');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [manualRecipient, setManualRecipient] = useState({ recipient_name: '', recipient_email: '' });

  // Program registrants for training / workshop / event awarding
  const [programSource, setProgramSource] = useState<{ type: 'training' | 'event'; id: string }>({ type: 'training', id: '' });
  const [registrants, setRegistrants] = useState<any[]>([]);
  const [selectedRegIds, setSelectedRegIds] = useState<number[]>([]);
  const [loadingRegs, setLoadingRegs] = useState(false);

  // Uploaded Official Certificate File (PNG/JPG/PDF) with preview-before-save support
  const [pendingCertFile, setPendingCertFile] = useState<File | null>(null);
  const [pendingCertPreviewUrl, setPendingCertPreviewUrl] = useState('');
  const [pendingCertMime, setPendingCertMime] = useState('');
  const [uploadedCertUrl, setUploadedCertUrl] = useState('');
  const [uploadedCertMime, setUploadedCertMime] = useState('');
  const [uploadedCertName, setUploadedCertName] = useState('');
  const [uploadingCert, setUploadingCert] = useState(false);

  const [studio, setStudio] = useState({
    activity_type: 'training' as 'training' | 'workshop' | 'periodic' | 'honor',
    training_id: '',
    event_id: '',
    title_ar: 'شهادة إتمام برنامج تدريبي معتمد',
    subtitle_ar: 'SAFE DIGITAL GENERATION — شهادة معتمدة',
    course_title: '',
    organizer_snapshot: 'مبادرة جيل رقمي آمن',
    training_date_snapshot: new Date().toISOString().slice(0, 10),
    body_text_ar: 'تشهد إدارة مبادرة جيل رقمي آمن بأن المشارك / المتدرب قد أتم بنجاح جميع المتطلبات والمهارات العملية المقررة في:',
    issue_date: new Date().toISOString().slice(0, 10),
    trainer_name: 'لجنة التدريب والتثقيف',
    hours_count: 0,
    grade_ar: 'اجتياز بنجاح',
    template_style: 'official_navy',
    primary_color: '#0A192F',
    accent_color: '#06B6D4',
    is_published: true
  });

  // Optional AI Helper (collapsed by default; never overrides an uploaded certificate file)
  const [showAiStudio, setShowAiStudio] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState('');

  const [issuing, setIssuing] = useState(false);
  const [previewCert, setPreviewCert] = useState<any | null>(null);
  const [editingCert, setEditingCert] = useState<any | null>(null);
  const [editingCertPendingFile, setEditingCertPendingFile] = useState<File | null>(null);
  const [editingCertPreviewUrl, setEditingCertPreviewUrl] = useState('');
  const [editingCertPreviewMime, setEditingCertPreviewMime] = useState('');
  const [savingEditCert, setSavingEditCert] = useState(false);
  const [suspendModalCert, setSuspendModalCert] = useState<{ id: number; recipient_name: string; certificate_number: string; reason: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const flashNotice = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4500);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5500);
  };

  const load = async () => {
    const [certsData, optsData] = await Promise.all([
      apiFetch(`/api/admin/certificates?search=${encodeURIComponent(search)}`).then((r) => r.json()),
      apiFetch('/api/admin/certificates/options').then((r) => (r.ok ? r.json() : { members: [], trainings: [], events: [] }))
    ]);
    setCerts(Array.isArray(certsData) ? certsData : []);
    setOptions({
      members: Array.isArray(optsData?.members) ? optsData.members : [],
      trainings: Array.isArray(optsData?.trainings) ? optsData.trainings : [],
      events: Array.isArray(optsData?.events) ? optsData.events : []
    });
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    return () => {
      if (pendingCertPreviewUrl && pendingCertPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(pendingCertPreviewUrl);
      }
    };
  }, [pendingCertPreviewUrl]);

  const clearPendingUpload = () => {
    if (pendingCertPreviewUrl && pendingCertPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(pendingCertPreviewUrl);
    }
    setPendingCertFile(null);
    setPendingCertPreviewUrl('');
    setPendingCertMime('');
  };

  const handleSelectOfficialCertFile = (file: File) => {
    try {
      validateAdminUploadFile(file);
      if (pendingCertPreviewUrl && pendingCertPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(pendingCertPreviewUrl);
      }
      const objectUrl = URL.createObjectURL(file);
      setPendingCertFile(file);
      setPendingCertPreviewUrl(objectUrl);
      setPendingCertMime(file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'));
      setErrorMsg('');
    } catch (err: any) {
      flashError(err?.message || 'ملف الشهادة غير صالح');
    }
  };

  const commitPendingOfficialCertFile = async (saveToTrainingToo = false): Promise<{ url: string; mime: string; name: string } | null> => {
    if (!pendingCertFile) {
      if (!uploadedCertUrl) return null;
      return { url: uploadedCertUrl, mime: uploadedCertMime, name: uploadedCertName };
    }
    setUploadingCert(true);
    try {
      const meta = await uploadAdminFileWithMeta(pendingCertFile, 'certificates');
      setUploadedCertUrl(meta.url);
      setUploadedCertMime(meta.mimetype);
      setUploadedCertName(meta.originalName || meta.filename);
      clearPendingUpload();

      if (saveToTrainingToo && studio.training_id) {
        const res = await apiFetch(`/api/admin/trainings/${studio.training_id}/certificate-template`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            certificate_image_url: meta.url,
            certificate_image_mime: meta.mimetype,
            certificate_file_name: meta.originalName || meta.filename
          })
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'تم رفع الملف ولكن تعذر ربطه بالتدريب');
        }
        await load();
        flashNotice('تم حفظ صورة الشهادة الرسمية وربطها بالتدريب بنجاح ✓');
      } else {
        flashNotice('تم رفع واعتماد ملف الشهادة الرسمية بنجاح ✓');
      }
      return { url: meta.url, mime: meta.mimetype, name: meta.originalName || meta.filename };
    } catch (err: any) {
      flashError(err?.message || 'تعذر رفع ملف الشهادة الرسمية');
      return null;
    } finally {
      setUploadingCert(false);
    }
  };

  const loadProgramRegistrants = async (type: 'training' | 'event', id: string) => {
    if (!id) {
      setRegistrants([]);
      setSelectedRegIds([]);
      return;
    }
    setLoadingRegs(true);
    try {
      const res = await apiFetch(`/api/admin/certificates/program-registrants?source_type=${type}&source_id=${id}`);
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setRegistrants(list);
      setSelectedRegIds(list.filter((r) => !r.already_certified && (type === 'event' || r.status !== 'pending')).map((r) => r.id));
    } finally {
      setLoadingRegs(false);
    }
  };

  const selectProgramForStudio = (type: 'training' | 'event', id: string) => {
    setProgramSource({ type, id });
    if (type === 'training') {
      const tr = options.trainings.find((t) => String(t.id) === id);
      if (tr) {
        clearPendingUpload();
        setUploadedCertUrl(tr.certificate_image_url || '');
        setUploadedCertMime(tr.certificate_image_mime || '');
        setUploadedCertName(tr.certificate_file_name || '');
        setStudio((prev) => ({
          ...prev,
          activity_type: 'training',
          training_id: id,
          event_id: '',
          course_title: tr.title_ar || prev.course_title,
          organizer_snapshot: tr.organizer_ar || prev.organizer_snapshot || 'مبادرة جيل رقمي آمن',
          training_date_snapshot: tr.start_date || prev.issue_date,
          trainer_name: tr.trainer_name || tr.organizer_ar || prev.trainer_name,
          hours_count: Number(tr.hours || 0),
          title_ar: 'شهادة إتمام برنامج تدريبي معتمد'
        }));
      }
    } else {
      const ev = options.events.find((e) => String(e.id) === id);
      if (ev) {
        const isPeriodic = ev.event_type === 'competition';
        setStudio((prev) => ({
          ...prev,
          activity_type: isPeriodic ? 'periodic' : 'workshop',
          event_id: id,
          training_id: '',
          course_title: ev.title_ar || prev.course_title,
          organizer_snapshot: ev.organizer || 'مبادرة جيل رقمي آمن',
          training_date_snapshot: ev.event_date || prev.issue_date,
          trainer_name: ev.organizer || prev.trainer_name,
          title_ar: isPeriodic ? 'شهادة مشاركة وتميز في الدوري التوعوي' : 'شهادة حضور ومشاركة في ورشة عمل'
        }));
      }
    }
    loadProgramRegistrants(type, id);
  };

  const runAiCertificateGenerator = async () => {
    if (!aiPrompt.trim() && !studio.course_title.trim()) {
      setAiError('اكتب وصفًا للشهادة أو اختر/أدخل اسم التدريب أو الورشة أو الدوري أولاً.');
      return;
    }
    setAiGenerating(true);
    setAiError('');
    try {
      const res = await apiFetch('/api/admin/certificates/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: aiPrompt.trim(),
          activity_type: studio.activity_type,
          program_title: studio.course_title.trim(),
          trainer_name: studio.trainer_name.trim(),
          hours_count: studio.hours_count,
          style_preference: CERT_STYLE_OPTIONS.find((s) => s.id === studio.template_style)?.label || ''
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'تعذر إنشاء الشهادة بالذكاء الاصطناعي');
        return;
      }
      setStudio((prev) => ({
        ...prev,
        title_ar: data.title_ar || prev.title_ar,
        subtitle_ar: data.subtitle_ar || prev.subtitle_ar,
        course_title: data.course_title || prev.course_title,
        body_text_ar: data.body_text_ar || prev.body_text_ar,
        hours_count: data.suggested_hours !== undefined ? Number(data.suggested_hours) : prev.hours_count,
        grade_ar: data.suggested_grade || prev.grade_ar,
        template_style: data.template_style || prev.template_style,
        primary_color: data.primary_color || prev.primary_color,
        accent_color: data.accent_color || prev.accent_color
      }));
      flashNotice('تمت صياغة بيانات الشهادة بنجاح ✓');
    } catch {
      setAiError('حدث خطأ في الاتصال بخادم الذكاء الاصطناعي.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleIssueCertificates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studio.course_title.trim() && !studio.training_id) {
      flashError('يرجى تحديد التدريب أو كتابة اسم التدريب أولاً');
      return;
    }

    setIssuing(true);
    try {
      let activeImageUrl = uploadedCertUrl;
      let activeImageMime = uploadedCertMime;
      let activeImageName = uploadedCertName;

      if (pendingCertFile) {
        const uploadedMeta = await commitPendingOfficialCertFile(Boolean(studio.training_id));
        if (!uploadedMeta) return;
        activeImageUrl = uploadedMeta.url;
        activeImageMime = uploadedMeta.mime;
        activeImageName = uploadedMeta.name;
      }

      if (studio.training_id && recipientMode === 'members') {
        if (selectedMemberIds.length === 0) {
          flashError('اختر الأعضاء الذين اجتازوا التدريب لإصدار الشهادة لهم فقط');
          return;
        }
        if (!activeImageUrl) {
          flashError('يرجى رفع صورة أو ملف PDF للشهادة الرسمية الخاصة بهذا التدريب أولاً');
          return;
        }
        const res = await apiFetch('/api/admin/certificates/issue-for-training', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            training_id: Number(studio.training_id),
            member_ids: selectedMemberIds,
            certificate_image_url: activeImageUrl,
            certificate_image_mime: activeImageMime,
            certificate_file_name: activeImageName,
            course_title: studio.course_title.trim(),
            organizer_snapshot: studio.organizer_snapshot.trim(),
            training_date_snapshot: studio.training_date_snapshot,
            issue_date: studio.issue_date,
            trainer_name: studio.trainer_name,
            hours_count: studio.hours_count,
            grade_ar: studio.grade_ar,
            title_ar: studio.title_ar,
            is_published: studio.is_published
          })
        });
        const data = await res.json();
        if (!res.ok) {
          flashError(data.error || 'تعذر إصدار الشهادات');
          return;
        }
        setSelectedMemberIds([]);
        flashNotice(
          `تم إصدار ${data.count} شهادة بالصورة الرسمية للأعضاء المحددين فقط ✓${
            data.skipped ? ` (تم تخطي ${data.skipped} حاصل عليها مسبقًا)` : ''
          }`
        );
        await load();
        return;
      }

      if (recipientMode === 'program') {
        if (!programSource.id) {
          flashError('اختر التدريب أو الورشة/الفعالية المراد منح الشهادات لمشاركيها');
          return;
        }
        if (selectedRegIds.length === 0) {
          flashError('حدد مشاركًا واحدًا على الأقل لإصدار الشهادة');
          return;
        }
        const res = await apiFetch('/api/admin/certificates/award-from-program', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source_type: programSource.type,
            source_id: Number(programSource.id),
            registration_ids: selectedRegIds,
            ...studio,
            certificate_image_url: activeImageUrl,
            certificate_image_mime: activeImageMime
          })
        });
        const data = await res.json();
        if (!res.ok) {
          flashError(data.error || 'تعذر إصدار الشهادات');
          return;
        }
        flashNotice(`تم منح وإصدار ${data.count} شهادة بنجاح ✓${data.skipped ? ` (تم تخطي ${data.skipped} لديه شهادة مسبقة)` : ''}`);
        await Promise.all([load(), loadProgramRegistrants(programSource.type, programSource.id)]);
        return;
      }

      if (recipientMode === 'members') {
        if (selectedMemberIds.length === 0) {
          flashError('حدد عضوًا واحدًا على الأقل من القائمة لإضافة الشهادة له');
          return;
        }
        const res = await apiFetch('/api/admin/certificates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...studio,
            training_id: studio.training_id ? Number(studio.training_id) : null,
            event_id: studio.event_id ? Number(studio.event_id) : null,
            certificate_image_url: activeImageUrl,
            certificate_image_mime: activeImageMime,
            member_ids: selectedMemberIds
          })
        });
        const data = await res.json();
        if (!res.ok) {
          flashError(data.error || 'تعذر إصدار الشهادات للأعضاء');
          return;
        }
        setSelectedMemberIds([]);
        flashNotice(`تمت إضافة وإصدار ${data.count} شهادة للأعضاء المحددين فقط ✓`);
        await load();
        return;
      }

      if (!manualRecipient.recipient_name.trim()) {
        flashError('أدخل اسم المستفيد لإصدار الشهادة');
        return;
      }
      const res = await apiFetch('/api/admin/certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...studio,
          training_id: studio.training_id ? Number(studio.training_id) : null,
          event_id: studio.event_id ? Number(studio.event_id) : null,
          certificate_image_url: activeImageUrl,
          certificate_image_mime: activeImageMime,
          recipient_name: manualRecipient.recipient_name.trim(),
          recipient_email: manualRecipient.recipient_email.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) {
        flashError(data.error || 'تعذر إصدار الشهادة');
        return;
      }
      setManualRecipient({ recipient_name: '', recipient_email: '' });
      flashNotice('تم إصدار الشهادة وحفظها بنجاح ✓');
      await load();
    } finally {
      setIssuing(false);
    }
  };

  const togglePublishCert = async (c: any) => {
    const nextPublished = Number(c.is_published ?? 1) === 1 ? 0 : 1;
    const res = await apiFetch(`/api/admin/certificates/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_published: nextPublished })
    });
    if (res.ok) {
      flashNotice(nextPublished ? 'تم إظهار الشهادة في صفحة العضو ✓' : 'تم إخفاء الشهادة عن العرض دون حذفها ✓');
      load();
    } else {
      flashError('تعذر تحديث حالة النشر');
    }
  };

  const reactivateCert = async (c: any) => {
    const res = await apiFetch(`/api/admin/certificates/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'valid', status_reason: '' })
    });
    if (res.ok) {
      flashNotice('تمت إعادة تفعيل الشهادة ✓');
      load();
    }
  };

  const submitSuspendCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendModalCert) return;
    const reason = suspendModalCert.reason.trim() || 'إيقاف إداري';
    const res = await apiFetch(`/api/admin/certificates/${suspendModalCert.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'suspended', status_reason: reason })
    });
    if (res.ok) {
      setSuspendModalCert(null);
      flashNotice('تم إيقاف الشهادة وتسجيل السبب في السجل الإداري ✓');
      load();
    } else {
      flashError('تعذر إيقاف الشهادة');
    }
  };

  const filteredMembers = options.members.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(m.full_name || '').toLowerCase().includes(q) ||
      String(m.member_number || '').toLowerCase().includes(q) ||
      String(m.email || '').toLowerCase().includes(q) ||
      String(m.committee_name || '').toLowerCase().includes(q)
    );
  });

  const filteredCerts = certs.filter((c) => {
    if (statusFilter === 'published') return c.status === 'valid' && Number(c.is_published ?? 1) === 1;
    if (statusFilter === 'hidden') return Number(c.is_published ?? 1) === 0;
    if (statusFilter === 'suspended') return c.status !== 'valid';
    return true;
  });

  const effectivePreviewImageUrl = pendingCertPreviewUrl || uploadedCertUrl;
  const effectivePreviewImageMime = pendingCertPreviewUrl ? pendingCertMime : uploadedCertMime;

  const previewRecipientName =
    recipientMode === 'members' && selectedMemberIds.length > 0
      ? options.members.find((m) => m.id === selectedMemberIds[0])?.full_name || 'اسم العضو المختار'
      : recipientMode === 'program' && selectedRegIds.length > 0
        ? registrants.find((r) => r.id === selectedRegIds[0])?.full_name || 'اسم المشارك'
        : manualRecipient.recipient_name.trim() || 'اسم العضو المجتاز (معاينة)';

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="إدارة الشهادات التدريبية"
        notice={notice}
        saveLabel="تحديث ومزامنة الشهادات"
        onSave={async () => {
          await load();
          flashNotice('تم تحديث سجل الشهادات التدريبية بنجاح ✓');
        }}
      />

      {errorMsg && (
        <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}

      {/* Main Official Training Certificate Issuance + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleIssueCertificates} className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-950 font-display">
                إصدار الشهادات التدريبية المعتمدة بالصورة الرسمية
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                اختر التدريب ← ارفع صورة أو PDF الشهادة الرسمية ← عاينها ← اختر الأعضاء الذين اجتازوا التدريب ← أصدر الشهادات لهم فقط.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAiStudio((s) => !s)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-600" />
              <span>{showAiStudio ? 'إخفاء الصياغة الذكية' : 'صياغة نصوص اختيارية'}</span>
            </button>
          </div>

          {showAiStudio && (
            <div className="bg-slate-950 text-white rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> مساعدة صياغة العنوان والتفاصيل (اختياري — لا تستبدل صورة الشهادة المرفوعة)
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="وصف مختصر للتدريب..."
                  className="flex-1 px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white placeholder:text-slate-300"
                />
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={runAiCertificateGenerator}
                  className="px-4 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold disabled:opacity-60"
                >
                  {aiGenerating ? 'جارٍ الصياغة...' : 'اقتراح النصوص'}
                </button>
              </div>
              {aiError && <p className="text-rose-300 font-semibold">{aiError}</p>}
            </div>
          )}

          {/* Step 1: Training / Event Selection */}
          <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 space-y-3">
            <p className="font-bold text-slate-950 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-blue-700" />
              <span>1. تحديد التدريب أو الورشة التابعة لها الشهادة</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={studio.training_id}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) selectProgramForStudio('training', id);
                  else setStudio((p) => ({ ...p, training_id: '' }));
                }}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="">-- اختر التدريب ({options.trainings.length}) --</option>
                {options.trainings.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title_ar} {t.certificate_image_url ? '✓ (له صورة شهادة)' : ''}
                  </option>
                ))}
              </select>
              <select
                value={studio.event_id}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) selectProgramForStudio('event', id);
                  else setStudio((p) => ({ ...p, event_id: '' }));
                }}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- أو اختيار ورشة / فعالية ({options.events.length}) --</option>
                {options.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title_ar}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                required
                placeholder="اسم التدريب *"
                value={studio.course_title}
                onChange={(e) => setStudio((p) => ({ ...p, course_title: e.target.value }))}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
              <input
                placeholder="الجهة المنظمة / المنفذة"
                value={studio.organizer_snapshot}
                onChange={(e) => setStudio((p) => ({ ...p, organizer_snapshot: e.target.value }))}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
              <input
                type="date"
                title="تاريخ التدريب"
                value={studio.training_date_snapshot}
                onChange={(e) => setStudio((p) => ({ ...p, training_date_snapshot: e.target.value }))}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono-num"
              />
            </div>
          </div>

          {/* Step 2: Upload / Preview Official Training Certificate Image or PDF */}
          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-950 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-amber-700" />
                <span>2. رفع / استبدال صورة الشهادة الرسمية للتدريب (PNG / JPG / JPEG / PDF)</span>
              </p>
              {(effectivePreviewImageUrl) && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {pendingCertFile ? 'معاينة قبل الحفظ جاهزة' : 'ملف الشهادة الرسمية معتمد ✓'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-4 py-2 border border-dashed border-amber-500 rounded-lg bg-white cursor-pointer hover:bg-amber-50 font-bold text-amber-900">
                <Upload className="w-4 h-4 text-amber-700" />
                <span>{effectivePreviewImageUrl ? 'استبدال ملف / صورة الشهادة' : 'اختيار صورة أو ملف PDF للشهادة'}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleSelectOfficialCertFile(file);
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              {pendingCertFile && (
                <button
                  type="button"
                  disabled={uploadingCert}
                  onClick={() => commitPendingOfficialCertFile(Boolean(studio.training_id))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{uploadingCert ? 'جارٍ الحفظ...' : studio.training_id ? 'حفظ الصورة على التدريب الآن' : 'رفع واعتماد الملف الآن'}</span>
                </button>
              )}

              {(pendingCertFile || uploadedCertUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    clearPendingUpload();
                    setUploadedCertUrl('');
                    setUploadedCertMime('');
                    setUploadedCertName('');
                  }}
                  className="px-3 py-2 border border-red-200 bg-white text-red-700 rounded-lg font-semibold hover:bg-red-50"
                >
                  إزالة المرفق
                </button>
              )}
            </div>

            {pendingCertFile && (
              <p className="text-[11px] font-semibold text-amber-900">
                الملف المحدد للمعاينة: <span className="font-mono-num">{pendingCertFile.name}</span> — يظهر بالمعاينة على اليسار وسيُرفع ويُحفظ تلقائيًا عند الضغط على حفظ أو إصدار.
              </p>
            )}
          </div>

          {/* Step 3: Select Passed Members */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-slate-900">3. اختيار الأعضاء الذين اجتازوا التدريب</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setRecipientMode('members')}
                  className={`px-3 py-1.5 rounded-lg font-bold border ${
                    recipientMode === 'members' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  الأعضاء ({options.members.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode('program')}
                  className={`px-3 py-1.5 rounded-lg font-bold border ${
                    recipientMode === 'program' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  مسجلو التدريب
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode('manual')}
                  className={`px-3 py-1.5 rounded-lg font-bold border ${
                    recipientMode === 'manual' ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  إدخال يدوي
                </button>
              </div>
            </div>

            {recipientMode === 'members' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو رقم العضوية (000001) أو البريد أو اللجنة..."
                    className="flex-1 min-w-[200px] px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedMemberIds(filteredMembers.map((m) => m.id))}
                    className="px-2.5 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-lg font-semibold"
                  >
                    تحديد الظاهر ({filteredMembers.length})
                  </button>
                  {selectedMemberIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedMemberIds([])}
                      className="px-2.5 py-2 border border-red-200 bg-white text-red-600 hover:bg-red-50 rounded-lg font-semibold"
                    >
                      إلغاء التحديد ({selectedMemberIds.length})
                    </button>
                  )}
                </div>
                <div className="max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {filteredMembers.length === 0 ? (
                    <p className="p-4 text-center text-slate-500">لا يوجد أعضاء مسجلون مطابقون للبحث.</p>
                  ) : (
                    filteredMembers.map((m) => {
                      const checked = selectedMemberIds.includes(m.id);
                      return (
                        <label key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 cursor-pointer hover:bg-blue-50/40">
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedMemberIds((prev) =>
                                  e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                )
                              }
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 truncate">
                                {m.full_name} <span className="font-mono-num text-blue-700">#{m.member_number}</span>
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {m.committee_name || 'عام'} {m.email ? `· ${m.email}` : ''}
                              </p>
                            </div>
                          </div>
                          {checked && <span className="text-[10px] font-bold text-emerald-700 shrink-0">مختار ✓</span>}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {recipientMode === 'program' && (
              <div className="space-y-2.5">
                {!programSource.id ? (
                  <p className="text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
                    اختر التدريب أو الورشة أولاً لعرض المسجلين ومنحهم الشهادات.
                  </p>
                ) : loadingRegs ? (
                  <p className="text-slate-500 p-3">جارٍ تحميل المشاركين...</p>
                ) : registrants.length === 0 ? (
                  <p className="text-slate-500 bg-white border border-slate-200 rounded-lg p-3">لا يوجد مسجلون في هذا البرنامج حتى الآن.</p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700">المسجلون ({registrants.length})</span>
                      <button
                        type="button"
                        onClick={() => setSelectedRegIds(registrants.filter((r) => !r.already_certified).map((r) => r.id))}
                        className="px-2.5 py-1 border border-slate-300 bg-white rounded font-semibold"
                      >
                        تحديد غير الممنوحين
                      </button>
                    </div>
                    <div className="max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                      {registrants.map((r) => {
                        const checked = selectedRegIds.includes(r.id);
                        return (
                          <label key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 cursor-pointer hover:bg-blue-50/40">
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedRegIds((prev) =>
                                    e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)
                                  )
                                }
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 truncate">{r.full_name}</p>
                                <p className="text-[11px] text-slate-500 font-mono-num truncate">
                                  {r.email} {r.matched_member_number ? `· عضو #${r.matched_member_number}` : ''}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                r.already_certified ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {r.already_certified ? `تم منحه (${r.certificate_number})` : 'غير ممنوح'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {recipientMode === 'manual' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  placeholder="اسم المستفيد الكامل *"
                  value={manualRecipient.recipient_name}
                  onChange={(e) => setManualRecipient((p) => ({ ...p, recipient_name: e.target.value }))}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                />
                <input
                  placeholder="البريد الإلكتروني (لربطها بحسابه إن وجد)"
                  value={manualRecipient.recipient_email}
                  onChange={(e) => setManualRecipient((p) => ({ ...p, recipient_email: e.target.value }))}
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">تاريخ الإصدار</span>
              <input
                type="date"
                value={studio.issue_date}
                onChange={(e) => setStudio((p) => ({ ...p, issue_date: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">المدرب / الجهة المانحة</span>
              <input
                value={studio.trainer_name}
                onChange={(e) => setStudio((p) => ({ ...p, trainer_name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </label>
            <label className="flex items-center gap-2 font-bold text-slate-800 pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={studio.is_published}
                onChange={(e) => setStudio((p) => ({ ...p, is_published: e.target.checked }))}
              />
              <span>نشر الشهادة فورًا للعضو</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={issuing || uploadingCert}
            className="w-full py-3 px-5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Award className="w-4 h-4" />
            <span>
              {issuing
                ? 'جارٍ إصدار الشهادات...'
                : recipientMode === 'members'
                  ? `إصدار الشهادة بالصورة الرسمية للأعضاء المحددين (${selectedMemberIds.length})`
                  : recipientMode === 'program'
                    ? `منح الشهادات للمشاركين المحددين (${selectedRegIds.length})`
                    : 'حفظ وإصدار الشهادة'}
            </span>
          </button>
        </form>

        {/* Live Preview of Uploaded Certificate Before Publish/Issue */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-950 font-display">معاينة الشهادة قبل النشر والإصدار</h3>
            <span className="text-[11px] font-bold text-blue-700">
              {effectivePreviewImageUrl ? 'صورة الشهادة الرسمية المرفوعة' : ACTIVITY_TYPE_LABELS[studio.activity_type] || 'برنامج معتمد'}
            </span>
          </div>
          {!effectivePreviewImageUrl && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              ارفع صورة الشهادة الرسمية للتدريب أعلاه لتظهر صورتك الأصلية هنا وتُعتمد للأعضاء المختارين دون قالب افتراضي.
            </div>
          )}
          <CertificateView
            compactActions
            qrDataUrl=""
            cert={{
              certificate_number: 'CERT-PREVIEW',
              recipient_name: previewRecipientName,
              course_title: studio.course_title || 'اسم التدريب المختار',
              training_title_snapshot: studio.course_title || 'اسم التدريب المختار',
              training_date_snapshot: studio.training_date_snapshot,
              organizer_snapshot: studio.organizer_snapshot,
              issue_date: studio.issue_date,
              trainer_name: studio.trainer_name,
              template_style: effectivePreviewImageUrl ? 'uploaded_image' : studio.template_style,
              activity_type: studio.activity_type,
              hours_count: studio.hours_count,
              grade_ar: studio.grade_ar,
              title_ar: studio.title_ar,
              subtitle_ar: studio.subtitle_ar,
              body_text_ar: studio.body_text_ar,
              primary_color: studio.primary_color,
              accent_color: studio.accent_color,
              certificate_image_url: effectivePreviewImageUrl,
              certificate_image_mime: effectivePreviewImageMime,
              status: 'valid',
              is_published: studio.is_published ? 1 : 0
            }}
          />
        </div>
      </div>

      {/* Issued Certificates Registry */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold font-display">سجل الشهادات الصادرة ({filteredCerts.length})</h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">كل الشهادات</option>
              <option value="published">السارية والمنشورة</option>
              <option value="hidden">المخفية عن العضو</option>
              <option value="suspended">الموقوفة / الملغاة</option>
            </select>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برقم الشهادة أو الاسم..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button type="button" onClick={load} className="px-3 py-1.5 text-xs bg-slate-900 text-white rounded-lg">
              بحث
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 text-start">رقم الشهادة</th>
                <th className="py-2.5 px-3 text-start">المستفيد</th>
                <th className="py-2.5 px-3 text-start">التدريب والجهة المنظمة</th>
                <th className="py-2.5 px-3 text-start">المستند</th>
                <th className="py-2.5 px-3 text-start">الحالة والنشر</th>
                <th className="py-2.5 px-3 text-start">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCerts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    لا توجد شهادات مطابقة.
                  </td>
                </tr>
              ) : (
                filteredCerts.map((c) => {
                  const isPublished = Number(c.is_published ?? 1) === 1;
                  const isPdf = Boolean(c.certificate_image_mime?.includes('pdf') || /\.pdf(\?|$)/i.test(String(c.certificate_image_url || '')));
                  return (
                    <tr key={c.id} className={c.status !== 'valid' ? 'bg-rose-50/40' : !isPublished ? 'bg-amber-50/30' : ''}>
                      <td className="py-2.5 px-3 font-mono-num font-bold text-blue-700">{c.certificate_number}</td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900">{c.recipient_name}</p>
                        {c.recipient_email && <p className="text-[11px] text-slate-400 font-mono-num">{c.recipient_email}</p>}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900">{c.training_title_snapshot || c.course_title}</p>
                        <p className="text-[11px] text-slate-500">
                          {c.organizer_snapshot || c.trainer_name || 'مبادرة جيل رقمي آمن'} · <span className="font-mono-num">{c.training_date_snapshot || c.issue_date}</span>
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        {c.certificate_image_url ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                            {isPdf ? <FileText className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                            <span>{isPdf ? 'ملف PDF مرفوع' : 'صورة رسمية مرفوعة'}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">سجل قديم</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`font-bold ${c.status === 'valid' ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {c.status === 'valid' ? 'سارية' : 'موقوفة'}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className={`font-semibold ${isPublished ? 'text-blue-700' : 'text-amber-700'}`}>
                            {isPublished ? 'منشورة' : 'مخفية'}
                          </span>
                        </div>
                        {c.status_reason && c.status !== 'valid' && (
                          <p className="text-[10px] text-rose-700">{c.status_reason}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewCert(c)}
                          className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" /> معاينة / تحميل
                        </button>
                        <a href={`/verify?cert=${c.certificate_number}`} target="_blank" rel="noopener noreferrer" className="text-slate-600 hover:underline">
                          تحقق QR
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCert({ ...c });
                            setEditingCertPendingFile(null);
                            setEditingCertPreviewUrl(c.certificate_image_url || '');
                            setEditingCertPreviewMime(c.certificate_image_mime || '');
                          }}
                          className="text-indigo-700 font-semibold hover:underline"
                        >
                          تعديل / استبدال الصورة
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePublishCert(c)}
                          className="inline-flex items-center gap-1 text-slate-700 hover:underline font-medium"
                        >
                          {isPublished ? <EyeOff className="w-3.5 h-3.5 text-amber-600" /> : <Eye className="w-3.5 h-3.5 text-emerald-700" />}
                          <span>{isPublished ? 'إخفاء' : 'نشر'}</span>
                        </button>
                        {c.status === 'valid' ? (
                          <button
                            type="button"
                            onClick={() => setSuspendModalCert({ id: c.id, recipient_name: c.recipient_name, certificate_number: c.certificate_number, reason: c.status_reason || '' })}
                            className="inline-flex items-center gap-1 text-rose-700 font-semibold hover:underline"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" /> إيقاف
                          </button>
                        ) : (
                          <button type="button" onClick={() => reactivateCert(c)} className="text-emerald-700 font-bold hover:underline">
                            إعادة تفعيل
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Certificate Full Preview / Download / Print Modal */}
      {previewCert && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-5 sm:p-6 space-y-4 border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-950 font-display">معاينة وتحميل الشهادة ({previewCert.certificate_number})</h3>
                <p className="text-xs text-slate-500">{previewCert.recipient_name} — {previewCert.training_title_snapshot || previewCert.course_title}</p>
              </div>
              <button type="button" onClick={() => setPreviewCert(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <CertificateView cert={previewCert} qrDataUrl="" />
          </div>
        </div>
      )}

      {/* Suspend Certificate with Reason Modal */}
      {suspendModalCert && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={submitSuspendCert} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-950 font-display">إيقاف الشهادة ({suspendModalCert.certificate_number})</h3>
              <button type="button" onClick={() => setSuspendModalCert(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <p className="text-slate-600">
              المستفيد: <strong>{suspendModalCert.recipient_name}</strong>. لن تُحذف الشهادة من السجلات، ويمكن إعادة تفعيلها لاحقًا.
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">سبب الإيقاف (يُحفظ في سجل العمليات ويظهر عند التحقق) *</label>
              <textarea
                required
                rows={3}
                value={suspendModalCert.reason}
                onChange={(e) => setSuspendModalCert({ ...suspendModalCert, reason: e.target.value })}
                placeholder="اكتب سبب إيقاف الشهادة..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSuspendModalCert(null)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold">
                إلغاء
              </button>
              <button type="submit" className="px-4 py-2 bg-rose-700 text-white rounded-lg font-bold">
                تأكيد الإيقاف
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Certificate + Replace Official Image Modal */}
      {editingCert && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 border border-slate-200 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-950 font-display">تعديل الشهادة أو استبدال صورتها ({editingCert.certificate_number})</h3>
              <button type="button" onClick={() => setEditingCert(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingEditCert(true);
                try {
                  let finalImageUrl = editingCert.certificate_image_url || '';
                  let finalImageMime = editingCert.certificate_image_mime || '';
                  if (editingCertPendingFile) {
                    const meta = await uploadAdminFileWithMeta(editingCertPendingFile, 'certificates');
                    finalImageUrl = meta.url;
                    finalImageMime = meta.mimetype;
                  }
                  const res = await apiFetch(`/api/admin/certificates/${editingCert.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...editingCert,
                      certificate_image_url: finalImageUrl,
                      certificate_image_mime: finalImageMime
                    })
                  });
                  if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    flashError(err.error || 'تعذر حفظ التعديلات');
                    return;
                  }
                  setEditingCert(null);
                  flashNotice('تم حفظ تعديلات الشهادة بنجاح ✓');
                  load();
                } catch (err: any) {
                  flashError(err?.message || 'حدث خطأ أثناء رفع أو حفظ الشهادة');
                } finally {
                  setSavingEditCert(false);
                }
              }}
              className="space-y-3"
            >
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2.5">
                <p className="font-bold text-amber-950">صورة / ملف الشهادة الرسمية</p>
                {editingCertPreviewUrl ? (
                  editingCertPreviewMime.includes('pdf') || /\.pdf(\?|$)/i.test(editingCertPreviewUrl) ? (
                    <div className="p-3 bg-white border border-amber-200 rounded-lg flex items-center justify-between">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-rose-600" /> ملف PDF محدد للمعاينة
                      </span>
                      <a href={editingCertPreviewUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">فتح</a>
                    </div>
                  ) : (
                    <img src={editingCertPreviewUrl} alt="معاينة الشهادة" className="w-full max-h-48 object-contain rounded-lg border border-amber-200 bg-white" />
                  )
                ) : (
                  <p className="text-slate-500">لا توجد صورة شهادة مرفوعة حاليًا</p>
                )}
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-dashed border-amber-500 bg-white rounded-lg cursor-pointer font-semibold text-amber-900">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{editingCertPreviewUrl ? 'استبدال صورة / PDF الشهادة' : 'رفع صورة / PDF للشهادة'}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        validateAdminUploadFile(f);
                        setEditingCertPendingFile(f);
                        setEditingCertPreviewUrl(URL.createObjectURL(f));
                        setEditingCertPreviewMime(f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'));
                      } catch (err: any) {
                        flashError(err?.message || 'ملف غير مدعوم');
                      }
                    }}
                  />
                </label>
              </div>

              <input required placeholder="اسم المستفيد" value={editingCert.recipient_name || ''} onChange={(e) => setEditingCert({ ...editingCert, recipient_name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input placeholder="البريد الإلكتروني" value={editingCert.recipient_email || ''} onChange={(e) => setEditingCert({ ...editingCert, recipient_email: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <input required placeholder="اسم التدريب" value={editingCert.training_title_snapshot || editingCert.course_title || ''} onChange={(e) => setEditingCert({ ...editingCert, course_title: e.target.value, training_title_snapshot: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={editingCert.training_date_snapshot || editingCert.issue_date || ''} onChange={(e) => setEditingCert({ ...editingCert, issue_date: e.target.value, training_date_snapshot: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
                <input placeholder="الجهة المنظمة / المدرب" value={editingCert.organizer_snapshot || editingCert.trainer_name || ''} onChange={(e) => setEditingCert({ ...editingCert, trainer_name: e.target.value, organizer_snapshot: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <select value={editingCert.status || 'valid'} onChange={(e) => setEditingCert({ ...editingCert, status: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="valid">سارية</option>
                  <option value="suspended">موقوفة</option>
                </select>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Number(editingCert.is_published ?? 1) === 1}
                    onChange={(e) => setEditingCert({ ...editingCert, is_published: e.target.checked ? 1 : 0 })}
                  />
                  <span>ظاهرة للعضو (منشورة)</span>
                </label>
              </div>
              {editingCert.status !== 'valid' && (
                <input
                  placeholder="سبب الإيقاف"
                  value={editingCert.status_reason || ''}
                  onChange={(e) => setEditingCert({ ...editingCert, status_reason: e.target.value })}
                  className="w-full px-3 py-2 border border-rose-300 rounded-lg bg-rose-50/40"
                />
              )}
              <button type="submit" disabled={savingEditCert} className="w-full py-2.5 bg-blue-700 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
                <Save className="w-4 h-4" /> {savingEditCert ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminCertificateImagesTab: React.FC = () => {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingByTraining, setPendingByTraining] = useState<Record<number, { file: File; previewUrl: string; mime: string; syncExisting: boolean }>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [previewUrl, setPreviewUrl] = useState<{ url: string; mime: string; title: string } | null>(null);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const flashNotice = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 5000);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/certificate-templates');
      const data = await res.json();
      setTemplates(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSelectFile = (trainingId: number, file: File) => {
    try {
      validateAdminUploadFile(file);
      const url = URL.createObjectURL(file);
      setPendingByTraining((prev) => ({
        ...prev,
        [trainingId]: {
          file,
          previewUrl: url,
          mime: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'),
          syncExisting: prev[trainingId]?.syncExisting ?? true
        }
      }));
      setErrorMsg('');
    } catch (err: any) {
      flashError(err?.message || 'نوع أو حجم الملف غير مدعوم');
    }
  };

  const saveTrainingTemplate = async (trainingId: number) => {
    const pending = pendingByTraining[trainingId];
    if (!pending) return;
    setSavingId(trainingId);
    try {
      const meta = await uploadAdminFileWithMeta(pending.file, 'certificates');
      const res = await apiFetch(`/api/admin/trainings/${trainingId}/certificate-template`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          certificate_image_url: meta.url,
          certificate_image_mime: meta.mimetype,
          certificate_file_name: meta.originalName || meta.filename,
          sync_existing_certificates: pending.syncExisting
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'تعذر حفظ صورة الشهادة');
      }
      if (pending.previewUrl.startsWith('blob:')) URL.revokeObjectURL(pending.previewUrl);
      setPendingByTraining((prev) => {
        const copy = { ...prev };
        delete copy[trainingId];
        return copy;
      });
      await load();
      flashNotice('تم حفظ واعتماد صورة الشهادة للتدريب بنجاح ✓');
    } catch (err: any) {
      flashError(err?.message || 'فشل رفع أو حفظ صورة الشهادة');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="إدارة صور الشهادات"
        notice={notice}
        saveLabel="تحديث قائمة صور الشهادات"
        onSave={load}
      />

      {errorMsg && (
        <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2 text-xs">
        <h3 className="text-base font-bold text-slate-950 font-display">قوالب صور الشهادات الرسمية لكل تدريب</h3>
        <p className="text-slate-600">
          ارفع صورة الشهادة الرسمية (PNG / JPG / JPEG) أو ملف PDF لكل تدريب وعاينها قبل الحفظ. يمكن استبدال الصورة وتحديثها في جميع الشهادات الصادرة لنفس التدريب بضغطة زر دون حذف أي شهادة.
        </p>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">جارٍ تحميل التدريبات وصور الشهادات...</div>
      ) : templates.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
          لا توجد تدريبات مسجلة بعد. أضف تدريبًا أولاً من قسم إدارة التدريبات.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {templates.map((t) => {
            const pending = pendingByTraining[t.id];
            const displayUrl = pending ? pending.previewUrl : t.certificate_image_url;
            const displayMime = pending ? pending.mime : (t.certificate_image_mime || '');
            const isPdf = Boolean(displayMime.includes('pdf') || /\.pdf(\?|$)/i.test(String(displayUrl || '')));

            return (
              <div key={t.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-950">{t.title_ar}</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        الجهة المنظمة: {t.organizer_ar || 'مبادرة جيل رقمي آمن'} · التاريخ:{' '}
                        <span className="font-mono-num">{t.start_date || '—'}</span>
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-bold shrink-0">
                      {Number(t.issued_certificates_count || 0)} شهادة مصدرة
                    </span>
                  </div>

                  {displayUrl ? (
                    <div className="border border-slate-200 rounded-xl bg-slate-50 p-3 space-y-2">
                      {isPdf ? (
                        <div className="py-6 text-center space-y-2">
                          <FileText className="w-8 h-8 text-rose-600 mx-auto" />
                          <p className="font-bold text-slate-800">ملف شهادة بصيغة PDF</p>
                          <button
                            type="button"
                            onClick={() => setPreviewUrl({ url: displayUrl, mime: displayMime, title: t.title_ar })}
                            className="text-blue-700 font-semibold underline"
                          >
                            معاينة ملف PDF
                          </button>
                        </div>
                      ) : (
                        <img
                          src={displayUrl}
                          alt={`شهادة ${t.title_ar}`}
                          onClick={() => setPreviewUrl({ url: displayUrl, mime: displayMime, title: t.title_ar })}
                          className="w-full h-44 object-contain bg-white rounded-lg cursor-pointer"
                        />
                      )}
                      {pending && (
                        <p className="text-[11px] font-bold text-amber-800 text-center">
                          معاينة قبل الحفظ — لم يتم الحفظ النهائي بعد
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="border border-dashed border-slate-300 rounded-xl bg-slate-50 py-10 text-center text-slate-500">
                      لم يتم رفع صورة شهادة لهذا التدريب بعد
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-dashed border-blue-400 bg-blue-50/50 hover:bg-blue-50 rounded-lg cursor-pointer font-bold text-blue-800">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{displayUrl ? 'استبدال صورة الشهادة' : 'رفع صورة الشهادة'}</span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSelectFile(t.id, f);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                    {displayUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewUrl({ url: displayUrl, mime: displayMime, title: t.title_ar })}
                        className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="w-3.5 h-3.5" /> معاينة كاملة
                      </button>
                    )}
                  </div>

                  {pending && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
                      <label className="flex items-center gap-2 font-semibold text-emerald-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pending.syncExisting}
                          onChange={(e) =>
                            setPendingByTraining((prev) => ({
                              ...prev,
                              [t.id]: { ...prev[t.id], syncExisting: e.target.checked }
                            }))
                          }
                        />
                        <span>تحديث الصورة في جميع الشهادات المصدرة لهذا التدريب ({Number(t.issued_certificates_count || 0)})</span>
                      </label>
                      <button
                        type="button"
                        disabled={savingId === t.id}
                        onClick={() => saveTrainingTemplate(t.id)}
                        className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingId === t.id ? 'جارٍ الرفع والحفظ...' : 'حفظ واعتماد صورة الشهادة'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-5 space-y-3 border border-slate-200 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-sm font-bold text-slate-950">معاينة شهادة تدريب: {previewUrl.title}</h4>
              <button type="button" onClick={() => setPreviewUrl(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {previewUrl.mime.includes('pdf') || /\.pdf(\?|$)/i.test(previewUrl.url) ? (
              <iframe src={previewUrl.url} title={previewUrl.title} className="w-full h-[70vh] rounded-xl border border-slate-200" />
            ) : (
              <img src={previewUrl.url} alt={previewUrl.title} className="w-full max-h-[75vh] object-contain mx-auto rounded-xl" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminPartnersTab: React.FC = () => {
  const { settings, refreshBootstrap } = useApp();
  const [partners, setPartners] = useState<any[]>([]);
  const [marquee, setMarquee] = useState({
    marquee_enabled: settings.marquee_enabled !== 'false',
    marquee_speed: Number(settings.marquee_speed || 28),
    marquee_direction: settings.marquee_direction === 'ltr' ? 'ltr' : 'rtl',
    marquee_color_mode: settings.marquee_color_mode === 'white' ? 'white' : 'color'
  });
  const [form, setForm] = useState({
    name_ar: '',
    name_en: '',
    partner_type: 'partner',
    description_ar: '',
    logo_url: '',
    website_url: '',
    show_in_marquee: true,
    marquee_order: 10
  });
  const [editingPartner, setEditingPartner] = useState<any | null>(null);
  const [notice, setNotice] = useState('');

  const flashNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3200);
  };

  const load = () => apiFetch('/api/admin/partners').then((r) => r.json()).then((d) => setPartners(Array.isArray(d) ? d : []));
  useEffect(() => { load(); }, []);

  const saveMarquee = async () => {
    await apiFetch('/api/admin/marquee-settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(marquee)
    });
    await refreshBootstrap();
    flashNotice('تم حفظ إعدادات الشريط المتحرك والشركاء بنجاح ✓');
  };

  const saveEditPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPartner) return;
    await apiFetch(`/api/admin/partners/${editingPartner.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name_ar: editingPartner.name_ar,
        name_en: editingPartner.name_en,
        partner_type: editingPartner.partner_type,
        description_ar: editingPartner.description_ar,
        description_en: editingPartner.description_en,
        logo_url: editingPartner.logo_url,
        website_url: editingPartner.website_url,
        marquee_order: Number(editingPartner.marquee_order ?? 10),
        show_in_marquee: Boolean(editingPartner.show_in_marquee),
        is_visible: Boolean(editingPartner.is_visible)
      })
    });
    setEditingPartner(null);
    flashNotice('تم حفظ تعديلات بيانات الشريك وموقعه الإلكتروني بنجاح ✓');
    load();
    refreshBootstrap();
  };

  return (
    <div className="space-y-6">
      <AdminSectionSaveBar
        sectionName="الشركاء والشريط المتحرك"
        notice={notice}
        saveLabel="حفظ جميع التغييرات"
        onSave={async () => {
          await saveMarquee();
          await load();
        }}
      />

      {/* Marquee Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-950 font-display">إعدادات شريط الشعارات المتحرك بالصفحة الرئيسية</h3>
          <button type="button" onClick={saveMarquee} className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg font-semibold">
            <Save className="w-3.5 h-3.5" /> حفظ إعدادات الشريط
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={marquee.marquee_enabled} onChange={(e) => setMarquee({ ...marquee, marquee_enabled: e.target.checked })} />
            <span>تفعيل وإظهار الشريط المتحرك</span>
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold">سرعة الحركة ({marquee.marquee_speed} ثانية للدورة)</span>
            <input type="range" min={10} max={70} value={marquee.marquee_speed} onChange={(e) => setMarquee({ ...marquee, marquee_speed: Number(e.target.value) })} className="w-full" />
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold">اتجاه الحركة</span>
            <select value={marquee.marquee_direction} onChange={(e) => setMarquee({ ...marquee, marquee_direction: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="rtl">من اليمين لليسار (RTL)</option>
              <option value="ltr">من اليسار لليمين (LTR)</option>
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold">عرض الشعارات</span>
            <select value={marquee.marquee_color_mode} onChange={(e) => setMarquee({ ...marquee, marquee_color_mode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
              <option value="color">الألوان الأصلية</option>
              <option value="white">شعارات بيضاء على خلفية داكنة</option>
            </select>
          </label>
        </div>
      </div>

      {/* Add Partner */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await apiFetch('/api/admin/partners', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
          setForm({ name_ar: '', name_en: '', partner_type: 'partner', description_ar: '', logo_url: '', website_url: '', show_in_marquee: true, marquee_order: 10 });
          flashNotice('تم حفظ وإضافة الشريك وموقعه الإلكتروني بنجاح ✓');
          load();
          refreshBootstrap();
        }}
        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs"
      >
        <div>
          <h3 className="text-base font-bold text-slate-950 font-display">إضافة جهة / وزارة / شركة / شريك / داعم جديد</h3>
          <p className="text-slate-500 mt-0.5">
            أضف اسم الجهة ورابط موقعها الإلكتروني (اختياري) ليتمكن الزوار من متابعة موقع الشريك أو الوزارة عند الضغط على شعاره.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input required placeholder="اسم الجهة بالعربية *" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
          <input placeholder="الاسم بالإنجليزية (اختياري)" value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
          <select value={form.partner_type} onChange={(e) => setForm({ ...form, partner_type: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
            <option value="partner">شريك استراتيجي</option>
            <option value="corporate">شركة</option>
            <option value="civil_society">مؤسسة / جمعية</option>
            <option value="government">وزارة / جهة حكومية</option>
            <option value="academic">جهة تعليمية</option>
            <option value="supporter">داعم</option>
          </select>
          <input type="number" placeholder="ترتيب الظهور" value={form.marquee_order} onChange={(e) => setForm({ ...form, marquee_order: Number(e.target.value) })} className="px-3 py-2 border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input dir="ltr" placeholder="رابط الموقع الإلكتروني للشريك (مثال: https://www.moss.gov.eg)" value={form.website_url} onChange={(e) => setForm({ ...form, website_url: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg font-mono-num" />
          <input placeholder="نبذة مختصرة عن الشريك ودوره (اختياري)" value={form.description_ar} onChange={(e) => setForm({ ...form, description_ar: e.target.value })} className="px-3 py-2 border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <label className="flex items-center justify-center gap-2 border border-dashed border-slate-300 rounded-lg py-2.5 cursor-pointer hover:bg-slate-50">
            <Upload className="w-4 h-4 text-blue-700" />
            <span>{form.logo_url ? 'تم رفع الشعار ✓' : 'رفع شعار الجهة *'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, logo_url: await uploadAdminFile(f, 'logos') }); }} />
          </label>
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={form.show_in_marquee} onChange={(e) => setForm({ ...form, show_in_marquee: e.target.checked })} />
            <span>إظهار الشعار تلقائيًا في الشريط المتحرك</span>
          </label>
        </div>
        <button type="submit" disabled={!form.logo_url} className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold disabled:opacity-50">
          <Save className="w-4 h-4" /> حفظ وإضافة الشريك
        </button>
      </form>

      {/* Partners List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {partners.map((p) => {
          const siteUrl = normalizeExternalUrl(p.website_url);
          return (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img src={p.logo_url} alt={p.name_ar} className="w-12 h-12 object-contain border border-slate-100 rounded-lg p-1 shrink-0 bg-white" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-slate-900 truncate">{p.name_ar}</p>
                    <p className="text-slate-500">ترتيب: {p.marquee_order} · {p.show_in_marquee ? 'ظاهر بالشريط' : 'مخفي من الشريط'}</p>
                    {siteUrl ? (
                      <a
                        href={siteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        className="inline-flex items-center gap-1 text-[11px] font-mono-num text-blue-700 hover:underline max-w-full truncate"
                      >
                        <Globe className="w-3 h-3 shrink-0" />
                        <span className="truncate">{siteUrl}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400">لا يوجد موقع إلكتروني مضاف — اضغط تعديل لإضافته</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingPartner({ ...p, show_in_marquee: Boolean(p.show_in_marquee), is_visible: Boolean(p.is_visible) })}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 rounded-lg font-semibold"
                >
                  <Edit3 className="w-3.5 h-3.5" /> تعديل البيانات والموقع
                </button>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/partners/${p.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ show_in_marquee: !p.show_in_marquee })
                      });
                      flashNotice('تم تحديث وحفظ ظهور الشريك في الشريط ✓');
                      load();
                      refreshBootstrap();
                    }}
                    className="px-2.5 py-1 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    {p.show_in_marquee ? 'إخفاء بالشريط' : 'إظهار بالشريط'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/partners/${p.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ is_visible: !p.is_visible })
                      });
                      flashNotice('تم تحديث وحفظ حالة الشريك ✓');
                      load();
                      refreshBootstrap();
                    }}
                    className="px-2.5 py-1 border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    {p.is_visible ? 'إخفاء' : 'تفعيل'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/partners/${p.id}`, { method: 'DELETE' });
                      flashNotice('تم حذف الشريك وحفظ التغييرات ✓');
                      load();
                      refreshBootstrap();
                    }}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                    title="حذف الشريك"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Partner Modal */}
      {editingPartner && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 max-h-[92vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-950 font-display">تعديل بيانات الشريك / الجهة: {editingPartner.name_ar}</h3>
              <button type="button" onClick={() => setEditingPartner(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={saveEditPartner} className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">اسم الجهة / الشريك (عربي) *</label>
                <input required value={editingPartner.name_ar || ''} onChange={(e) => setEditingPartner({ ...editingPartner, name_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الاسم بالإنجليزية</label>
                <input value={editingPartner.name_en || ''} onChange={(e) => setEditingPartner({ ...editingPartner, name_en: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">تصنيف الجهة</label>
                  <select value={editingPartner.partner_type || 'partner'} onChange={(e) => setEditingPartner({ ...editingPartner, partner_type: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="umbrella">المظلة الرسمية</option>
                    <option value="government">وزارة / جهة حكومية</option>
                    <option value="partner">شريك استراتيجي</option>
                    <option value="corporate">شركة</option>
                    <option value="civil_society">مؤسسة / جمعية</option>
                    <option value="academic">جهة تعليمية</option>
                    <option value="supporter">داعم</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ترتيب الظهور</label>
                  <input type="number" value={editingPartner.marquee_order ?? 10} onChange={(e) => setEditingPartner({ ...editingPartner, marquee_order: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">رابط الموقع الإلكتروني للشريك (اتركه فارغًا إن لم يوجد)</label>
                <input
                  dir="ltr"
                  placeholder="https://www.moss.gov.eg"
                  value={editingPartner.website_url === '/' ? '' : editingPartner.website_url || ''}
                  onChange={(e) => setEditingPartner({ ...editingPartner, website_url: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">الوصف بالعربية</label>
                <textarea rows={2} value={editingPartner.description_ar || ''} onChange={(e) => setEditingPartner({ ...editingPartner, description_ar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
                <img src={editingPartner.logo_url} alt={editingPartner.name_ar} className="w-12 h-12 object-contain bg-white border rounded-lg p-1 shrink-0" />
                <label className="flex-1 flex items-center justify-center gap-1.5 border border-dashed border-blue-400 bg-white rounded-lg py-2 cursor-pointer font-semibold text-blue-800">
                  <Upload className="w-3.5 h-3.5" />
                  <span>تغيير / استبدال شعار الشريك</span>
                  <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setEditingPartner({ ...editingPartner, logo_url: await uploadAdminFile(f, 'logos') }); }} />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input type="checkbox" checked={Boolean(editingPartner.show_in_marquee)} onChange={(e) => setEditingPartner({ ...editingPartner, show_in_marquee: e.target.checked })} />
                  <span>إظهار بالشريط المتحرك</span>
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input type="checkbox" checked={Boolean(editingPartner.is_visible)} onChange={(e) => setEditingPartner({ ...editingPartner, is_visible: e.target.checked })} />
                  <span>ظاهر في صفحة الشركاء</span>
                </label>
              </div>
              <button type="submit" className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-semibold inline-flex items-center justify-center gap-1.5">
                <Save className="w-4 h-4" /> حفظ التعديلات
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
