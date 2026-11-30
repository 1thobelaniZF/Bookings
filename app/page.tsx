'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  LayoutList,
  Settings2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Users,
  Pencil,
  Trash2,
  CalendarX,
  Check,
  AlertCircle,
  CalendarClock,
  Map as MapIcon,
  DoorOpen,
  Search,
  Sun,
  Moon,
} from 'lucide-react';
import { ALLOWED_EMAIL_DOMAIN, isAllowedEmail } from '@/lib/email';
import type { BookingWithRoom, Room, StaffMember } from '@/lib/types';

// Deterministic, refined colour per room — used across the calendar, dashboard,
// and room chips so each room is recognisable at a glance.
const ROOM_COLORS = [
  '#5e2b8a', // purple
  '#2f7d8a', // teal
  '#b5561f', // burnt orange
  '#3a6ea5', // steel blue
  '#7a4b9c', // violet
  '#2f8a5b', // green
  '#a13b6a', // plum
  '#8a6d2f', // ochre
];
function roomColor(roomId: number): string {
  return ROOM_COLORS[Math.abs(roomId) % ROOM_COLORS.length];
}


function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

// Calendar display window (local hours).
const DAY_START = 7; // 07:00
const DAY_END = 20; // 20:00
const HOUR_PX = 48;
const DEFAULT_DURATION_MIN = 60;

// ---- Date helpers (all operate in the browser's local timezone) ----------
function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function fmtTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function fmtDateLong(d: Date): string {
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
// Convert a Date to the value string for <input type="datetime-local">.
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

interface Identity {
  name: string;
  email: string;
}

// "Switch user": a person with swap arrows, drawn to match the lucide icon style.
function SwitchUserIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="7" r="4" />
      <path d="M2 21v-2a4 4 0 0 1 4-4h5" />
      <path d="M15 12h7m-2.5-2.5 2.5 2.5-2.5 2.5" />
      <path d="M22 19h-7m2.5-2.5-2.5 2.5 2.5 2.5" />
    </svg>
  );
}

interface FormState {
  id: number | null;
  roomId: number;
  title: string;
  attendees: string[]; // selected/entered attendee emails
  repeat: 'none' | 'daily' | 'weekly';
  repeatCount: number;
  start: string; // datetime-local value
  end: string; // datetime-local value
}

// Split raw typed text into individual email strings (handles pasted lists).
function parseAttendees(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}

export default function Page() {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('booking_identity');
      if (raw) setIdentity(JSON.parse(raw));
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  const saveIdentity = (id: Identity) => {
    setIdentity(id);
    try {
      localStorage.setItem('booking_identity', JSON.stringify(id));
    } catch {
      /* ignore */
    }
  };

  const signOut = () => {
    setIdentity(null);
    try {
      localStorage.removeItem('booking_identity');
    } catch {
      /* ignore */
    }
  };

  if (!ready) return null;
  if (!identity) return <IdentityGate onSubmit={saveIdentity} />;
  return <BookingApp identity={identity} onSignOut={signOut} />;
}

// ---- Identity gate -------------------------------------------------------
function IdentityGate({ onSubmit }: { onSubmit: (id: Identity) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [manual, setManual] = useState(false);
  const [query, setQuery] = useState('');

  // Staff pick their own name; typing details is the fallback for anyone not listed.
  useEffect(() => {
    fetch('/api/staff')
      .then((r) => r.json())
      .then((d) => setStaff(d.staff ?? []))
      .catch(() => {
        /* no list: manual entry still works */
      });
  }, []);

  const submit = () => {
    if (!name.trim()) return setErr('Please enter your name.');
    if (!isAllowedEmail(email)) return setErr(`Please use your @${ALLOWED_EMAIL_DOMAIN} email address.`);
    onSubmit({ name: name.trim(), email: email.trim() });
  };

  const q = query.trim().toLowerCase();
  const shown = staff.filter((s) => !q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q));
  const picking = staff.length > 0 && !manual;

  return (
    <div className="gate">
      <div className="gate-card">
        <h1>Room Booking</h1>
        {picking ? (
          <>
            <p>Who are you? Pick your name to continue.</p>
            <div className="form-grid">
              <input
                type="text"
                autoFocus
                value={query}
                placeholder="Search your name"
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="staff-list gate-list">
                {shown.map((m) => (
                  <button
                    key={m.email}
                    type="button"
                    className="staff-row"
                    onClick={() => onSubmit({ name: m.name, email: m.email })}
                  >
                    <span className="avatar sm">{initials(m.name)}</span>
                    <span className="staff-who">
                      <span className="staff-name">{m.name}</span>
                      <span className="staff-email">{m.email}</span>
                    </span>
                  </button>
                ))}
                {shown.length === 0 && <div className="staff-empty">No one matches “{query}”</div>}
              </div>
              <button type="button" className="btn btn-ghost" onClick={() => setManual(true)}>
                Not on the list? Enter your details
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Tell us who you are so we can attach your bookings to you.</p>
            <div className="form-grid">
              <label className="field">
                Your name
                <input
                  type="text"
                  value={name}
                  placeholder="Jane Doe"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                />
              </label>
              <label className="field">
                Work email
                <input
                  type="email"
                  value={email}
                  placeholder={`jane@${ALLOWED_EMAIL_DOMAIN}`}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                />
              </label>
              {err && <div className="form-error">{err}</div>}
              <button className="btn btn-primary" onClick={submit}>
                Continue
              </button>
              {staff.length > 0 && (
                <button type="button" className="btn btn-ghost" onClick={() => setManual(false)}>
                  Back to the staff list
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---- Main app ------------------------------------------------------------
function BookingApp({ identity, onSignOut }: { identity: Identity; onSignOut: () => void }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));
  const [bookings, setBookings] = useState<BookingWithRoom[]>([]);
  const [myBookings, setMyBookings] = useState<BookingWithRoom[]>([]);
  const [allBookings, setAllBookings] = useState<BookingWithRoom[]>([]);
  const [view, setView] = useState<'calendar' | 'all' | 'admin'>('all');
  const [allMode, setAllMode] = useState<'list' | 'plan'>('plan');
  const [upcomingScope, setUpcomingScope] = useState<'everyone' | 'mine'>('everyone');
  const [cmdOpen, setCmdOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [isAdmin, setIsAdmin] = useState(false);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [form, setForm] = useState<FormState | null>(null);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const hours = useMemo(
    () => Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i),
    []
  );
  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;

  // Load rooms (and learn whether this user is an admin).
  const loadRooms = useCallback(() => {
    fetch(`/api/rooms?email=${encodeURIComponent(identity.email)}`)
      .then((r) => r.json())
      .then((d) => {
        setRooms(d.rooms);
        setIsAdmin(Boolean(d.isAdmin));
        setSelectedRoomId((prev) =>
          prev != null && d.rooms.some((r: Room) => r.id === prev)
            ? prev
            : d.rooms[0]?.id ?? null
        );
      })
      .catch(() => showToast('Failed to load rooms.', 'err'));
  }, [identity.email, showToast]);

  useEffect(() => loadRooms(), [loadRooms]);

  // Load the staff directory once for the attendee picker.
  useEffect(() => {
    fetch('/api/staff')
      .then((r) => r.json())
      .then((d) => setStaff(d.staff ?? []))
      .catch(() => {
        /* picker still works with manual entry */
      });
  }, []);

  const loadWeekBookings = useCallback(() => {
    if (selectedRoomId == null) return;
    const from = weekStart.toISOString();
    const to = addDays(weekStart, 7).toISOString();
    fetch(`/api/bookings?roomId=${selectedRoomId}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((r) => r.json())
      .then((d) => setBookings(d.bookings))
      .catch(() => showToast('Failed to load bookings.', 'err'));
  }, [selectedRoomId, weekStart, showToast]);

  const loadMyBookings = useCallback(() => {
    fetch(`/api/bookings?email=${encodeURIComponent(identity.email)}`)
      .then((r) => r.json())
      .then((d) => setMyBookings(d.bookings))
      .catch(() => showToast('Failed to load your bookings.', 'err'));
  }, [identity.email, showToast]);

  const loadAllBookings = useCallback(() => {
    fetch(`/api/bookings?from=${encodeURIComponent(new Date().toISOString())}`)
      .then((r) => r.json())
      .then((d) => setAllBookings(d.bookings))
      .catch(() => showToast('Failed to load bookings.', 'err'));
  }, [showToast]);

  useEffect(() => loadWeekBookings(), [loadWeekBookings]);
  useEffect(() => loadMyBookings(), [loadMyBookings]);
  useEffect(() => loadAllBookings(), [loadAllBookings]);

  const refresh = () => {
    loadWeekBookings();
    loadMyBookings();
    loadAllBookings();
  };

  // Open the modal for a brand-new booking, optionally pre-filled from a slot.
  const openNew = (slotStart?: Date, roomId?: number) => {
    const start = slotStart ?? nextRoundHour();
    const end = new Date(start.getTime() + DEFAULT_DURATION_MIN * 60000);
    setForm({
      id: null,
      roomId: roomId ?? selectedRoomId ?? rooms[0]?.id ?? 0,
      title: '',
      attendees: [],
      repeat: 'none',
      repeatCount: 4,
      start: toLocalInput(start),
      end: toLocalInput(end),
    });
  };

  const openEdit = (b: BookingWithRoom) => {
    setForm({
      id: b.id,
      roomId: b.roomId,
      title: b.title,
      attendees: [...b.attendees],
      repeat: 'none', // editing changes a single occurrence only
      repeatCount: 4,
      start: toLocalInput(new Date(b.startTime)),
      end: toLocalInput(new Date(b.endTime)),
    });
  };

  const submitForm = async (f: FormState): Promise<string | null> => {
    const payload = {
      roomId: f.roomId,
      title: f.title,
      bookedByName: identity.name,
      bookedByEmail: identity.email,
      attendees: f.attendees,
      startTime: new Date(f.start).toISOString(),
      endTime: new Date(f.end).toISOString(),
      recurrence:
        !f.id && f.repeat !== 'none'
          ? { frequency: f.repeat, count: f.repeatCount }
          : undefined,
    };
    const url = f.id ? `/api/bookings/${f.id}` : '/api/bookings';
    const method = f.id ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      return d.error ?? 'Something went wrong.';
    }
    const data = await res.json().catch(() => ({}));
    setForm(null);
    refresh();
    const madeCount = data.count ?? 1;
    showToast(
      f.id
        ? 'Booking updated.'
        : madeCount > 1
          ? `Booked ${madeCount} sessions!`
          : 'Room booked!',
      'ok'
    );
    return null;
  };

  const cancelBooking = async (b: BookingWithRoom) => {
    if (!confirm(`Cancel "${b.title}" in ${b.roomName}?`)) return;
    const res = await fetch(`/api/bookings/${b.id}?email=${encodeURIComponent(identity.email)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      showToast(d.error ?? 'Failed to cancel.', 'err');
      return;
    }
    refresh();
    showToast('Booking cancelled.', 'ok');
  };

  const upcomingMine = myBookings
    .filter((b) => new Date(b.endTime) >= new Date())
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const isThisWeek = sameDay(weekStart, startOfWeek(new Date()));

  // Theme: the <head> script may already have applied a saved choice; otherwise
  // we mirror the system setting so the toggle icon starts out correct.
  useEffect(() => {
    const saved = document.documentElement.dataset.theme;
    if (saved === 'light' || saved === 'dark') setTheme(saved);
    else if (window.matchMedia('(prefers-color-scheme: dark)').matches) setTheme('dark');
  }, []);
  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('theme', next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // ⌘K / Ctrl+K opens the command bar from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const showAll = (mode: 'list' | 'plan') => {
    setView('all');
    setAllMode(mode);
  };
  const commands: Command[] = [
    { id: 'new', group: 'Actions', label: 'New booking', icon: <Plus />, run: () => openNew() },
    { id: 'plan', group: 'Go to', label: 'Floor plan', icon: <MapIcon />, run: () => showAll('plan') },
    { id: 'list', group: 'Go to', label: 'All bookings list', icon: <LayoutList />, run: () => showAll('list') },
    { id: 'cal', group: 'Go to', label: 'Calendar', icon: <CalendarDays />, run: () => setView('calendar') },
    ...(isAdmin
      ? [{ id: 'admin', group: 'Go to', label: 'Manage rooms', icon: <Settings2 />, run: () => setView('admin') }]
      : []),
    ...rooms.map((r) => ({
      id: `book-${r.id}`,
      group: 'Rooms',
      label: `Book ${r.name}`,
      hint: `${r.capacity} seats`,
      icon: <DoorOpen />,
      run: () => openNew(undefined, r.id),
    })),
    ...rooms.map((r) => ({
      id: `cal-${r.id}`,
      group: 'Rooms',
      label: `${r.name} calendar`,
      icon: <CalendarDays />,
      run: () => {
        setSelectedRoomId(r.id);
        setView('calendar');
      },
    })),
    ...upcomingMine.map((b) => ({
      id: `edit-${b.id}`,
      group: 'My bookings',
      label: `Edit: ${b.title}`,
      hint: `${b.roomName} · ${fmtDateLong(new Date(b.startTime))} ${fmtTime(new Date(b.startTime))}`,
      icon: <Pencil />,
      run: () => openEdit(b),
    })),
    {
      id: 'theme',
      group: 'Settings',
      label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
      icon: theme === 'dark' ? <Sun /> : <Moon />,
      run: toggleTheme,
    },
    { id: 'signout', group: 'Settings', label: 'Switch user', icon: <SwitchUserIcon />, run: onSignOut },
  ];

  // Your upcoming bookings, shown under both the calendar and the All bookings page.
  const myEmail = identity.email.toLowerCase();
  const upcomingEveryone = allBookings
    .filter((b) => new Date(b.endTime) >= new Date())
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const upcomingList = upcomingScope === 'mine' ? upcomingMine : upcomingEveryone;

  // Upcoming bookings (everyone's, or just yours), shown under both the calendar and the
  // All bookings page. Only your own bookings can be edited or cancelled.
  const myBookingsPanel = (
    <div className="panel">
      <div className="allbk-head">
        <h2>Upcoming bookings</h2>
        <span className="allbk-count">{upcomingList.length}</span>
        <div className="spacer" />
        <div className="view-toggle sub">
          <button
            className={upcomingScope === 'everyone' ? 'active' : ''}
            onClick={() => setUpcomingScope('everyone')}
          >
            <Users />
            Everyone
          </button>
          <button className={upcomingScope === 'mine' ? 'active' : ''} onClick={() => setUpcomingScope('mine')}>
            <CalendarClock />
            Mine
          </button>
        </div>
      </div>
      {upcomingList.length === 0 ? (
        <div className="empty">
          <CalendarClock />
          {upcomingScope === 'mine'
            ? 'You have no upcoming bookings. Use New booking to book a room.'
            : 'No upcoming bookings yet. Use New booking to book a room.'}
        </div>
      ) : (
        <div className="mybk-list">
          {upcomingList.map((b) => {
            const s = new Date(b.startTime);
            const e = new Date(b.endTime);
            const mine = b.bookedByEmail.toLowerCase() === myEmail;
            return (
              <div key={b.id} className="mybk-row">
                <div className="info">
                  <div className="t">{b.title}</div>
                  <div className="s">
                    {b.roomName} — {fmtDateLong(s)}, {fmtTime(s)}–{fmtTime(e)}
                    {upcomingScope === 'everyone' && ` · ${mine ? 'You' : b.bookedByName}`}
                    {b.attendees.length > 0 &&
                      ` · ${b.attendees.length} guest${b.attendees.length === 1 ? '' : 's'}`}
                  </div>
                </div>
                {mine && (
                  <div className="mybk-actions">
                    <button className="btn" onClick={() => openEdit(b)}>
                      <Pencil />
                      Edit
                    </button>
                    <button className="btn btn-danger" onClick={() => cancelBooking(b)}>
                      <Trash2 />
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="topbar">
        <div className="topbar-side" />
        <button className="cmd-trigger" onClick={() => setCmdOpen(true)} aria-label="Open command bar">
          <Search />
          <span className="cmd-trigger-text">Search or jump to…</span>
          <kbd>⌘K</kbd>
        </button>
        <div className="identity">
          <button
            className="btn btn-ghost icon"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </button>
          <span className="avatar" title={identity.email}>
            {initials(identity.name)}
          </span>
          <strong>{identity.name}</strong>
          <button className="btn btn-ghost" onClick={onSignOut} title="Switch user">
            <SwitchUserIcon />
            <span className="btn-label">Switch user</span>
          </button>
        </div>
      </div>

      <div className="container">
        <div className="toolbar">
          <div className="view-toggle">
            <button className={view === 'all' ? 'active' : ''} onClick={() => setView('all')}>
              <LayoutList />
              All bookings
            </button>
            <button
              className={view === 'calendar' ? 'active' : ''}
              onClick={() => setView('calendar')}
            >
              <CalendarDays />
              Calendar
            </button>
            {isAdmin && (
              <button className={view === 'admin' ? 'active' : ''} onClick={() => setView('admin')}>
                <Settings2 />
                Manage rooms
              </button>
            )}
          </div>

          {view === 'calendar' && (
            <>
              <label className="field" style={{ minWidth: 200 }}>
                Room
                <select
                  value={selectedRoomId ?? ''}
                  onChange={(e) => setSelectedRoomId(Number(e.target.value))}
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="spacer" />

              <div className="week-nav">
                <button className="btn icon" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Previous week">
                  <ChevronLeft />
                </button>
                <span className="week-label">
                  {fmtDateLong(weekStart)} – {fmtDateLong(addDays(weekStart, 6))}
                </span>
                <button className="btn icon" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Next week">
                  <ChevronRight />
                </button>
                {!isThisWeek && (
                  <button className="btn" onClick={() => setWeekStart(startOfWeek(new Date()))}>
                    Today
                  </button>
                )}
              </div>
            </>
          )}

          {view !== 'calendar' && <div className="spacer" />}

          {view !== 'admin' && (
            <button className="btn btn-primary" onClick={() => openNew()}>
              <Plus />
              New booking
            </button>
          )}
        </div>

        {view === 'admin' ? (
          <AdminRooms
            rooms={rooms}
            requesterEmail={identity.email}
            onChanged={loadRooms}
            showToast={showToast}
          />
        ) : view === 'calendar' ? (
          <>
        {selectedRoom && (
          <div className="room-meta">
            <span className="chip room-pill">{selectedRoom.name}</span>
            <span className="chip">
              <Users /> {selectedRoom.capacity} seats
            </span>
            {selectedRoom.amenities
              .split(',')
              .map((a) => a.trim())
              .filter(Boolean)
              .map((a) => (
                <span key={a} className="chip">
                  {a}
                </span>
              ))}
            <span className="spacer" />
            <span className="legend">
              <span>
                <span className="dot booked" />
                Booked
              </span>
              <span>
                <span className="dot mine" />
                Yours
              </span>
              <span>
                <span className="dot free" />
                Free
              </span>
            </span>
          </div>
        )}

        <div className="calendar">
          <div className="calendar-scroll">
            <div className="cal-grid">
              {/* Header row */}
              <div className="cal-corner" />
              {weekDays.map((d) => {
                const today = sameDay(d, new Date());
                return (
                  <div key={d.toISOString()} className={`cal-dayhead${today ? ' today' : ''}`}>
                    <div className="dow">{d.toLocaleDateString([], { weekday: 'short' })}</div>
                    <div className="dnum">
                      <span>{d.getDate()}</span>
                    </div>
                  </div>
                );
              })}

              {/* Time column */}
              <div className="cal-timecol">
                {hours.map((h) => (
                  <div key={h} className="cal-timelabel">
                    {h % 12 === 0 ? 12 : h % 12}
                    {h < 12 ? 'am' : 'pm'}
                  </div>
                ))}
              </div>

              {/* Day columns */}
              {weekDays.map((day, di) => {
                const isWeekend = di >= 5;
                const isToday = sameDay(day, new Date());
                const dayBookings = bookings.filter((b) => sameDay(new Date(b.startTime), day));
                return (
                  <div
                    key={day.toISOString()}
                    className={`cal-daycol${isWeekend ? ' weekend' : ''}${isToday ? ' today' : ''}`}
                  >
                    {hours.map((h) => {
                      const slotStart = new Date(day);
                      slotStart.setHours(h, 0, 0, 0);
                      return (
                        <div
                          key={h}
                          className="cal-slot"
                          onClick={() => openNew(slotStart)}
                          title={`Book ${fmtTime(slotStart)}`}
                        />
                      );
                    })}
                    {isToday && <NowLine />}
                    {dayBookings.map((b) => (
                      <BookingBlock
                        key={b.id}
                        booking={b}
                        mine={b.bookedByEmail.toLowerCase() === identity.email.toLowerCase()}
                        onClick={() => openEdit(b)}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {myBookingsPanel}
          </>
        ) : (
          <AllBookings
            bookings={allBookings}
            rooms={rooms}
            identityEmail={identity.email}
            onEdit={openEdit}
            onCancel={cancelBooking}
            onBookRoom={(roomId) => openNew(undefined, roomId)}
            mode={allMode}
            setMode={setAllMode}
          />
        )}
        {view === 'all' && myBookingsPanel}
      </div>

      {form && (
        <BookingModal
          form={form}
          rooms={rooms}
          staff={staff}
          organizerEmail={identity.email}
          isEdit={form.id != null}
          onClose={() => setForm(null)}
          onSubmit={submitForm}
        />
      )}

      {cmdOpen && <CommandBar commands={commands} onClose={() => setCmdOpen(false)} />}

      {toast && (
        <div className={`toast ${toast.kind}`}>
          {toast.kind === 'err' ? <AlertCircle /> : <Check />}
          {toast.msg}
        </div>
      )}
    </>
  );
}

function nextRoundHour(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

// ---- Command bar (⌘K) ---------------------------------------------------
interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

function CommandBar({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Every word typed must appear somewhere in the label or hint.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = commands.filter((c) => {
    const hay = `${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('.cmd-item.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';
  return (
    <div className="modal-overlay cmd-overlay" onClick={onClose}>
      <div className="cmd" role="dialog" aria-label="Command bar" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input">
          <Search />
          <input
            autoFocus
            type="text"
            value={query}
            placeholder="Type a command or room name…"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd>esc</kbd>
        </div>
        <div className="cmd-list" ref={listRef}>
          {results.length === 0 && <div className="cmd-empty">No matches for “{query}”</div>}
          {results.map((c, i) => {
            const header = c.group !== lastGroup ? c.group : null;
            lastGroup = c.group;
            return (
              <div key={c.id}>
                {header && <div className="cmd-group">{header}</div>}
                <button
                  className={`cmd-item${i === active ? ' active' : ''}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(c)}
                >
                  {c.icon}
                  <span className="cmd-label">{c.label}</span>
                  {c.hint && <span className="cmd-hint">{c.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---- All bookings dashboard ---------------------------------------------
function roomStatusNow(
  roomId: number,
  bookings: BookingWithRoom[],
  now: Date
): { busy: boolean; until?: string; title?: string } {
  const t = now.getTime();
  const cur = bookings.find(
    (b) =>
      b.roomId === roomId &&
      new Date(b.startTime).getTime() <= t &&
      new Date(b.endTime).getTime() > t
  );
  return cur ? { busy: true, until: cur.endTime, title: cur.title } : { busy: false };
}

function AllBookings({
  bookings,
  rooms,
  identityEmail,
  onEdit,
  onCancel,
  onBookRoom,
  mode,
  setMode,
}: {
  bookings: BookingWithRoom[];
  rooms: Room[];
  identityEmail: string;
  onEdit: (b: BookingWithRoom) => void;
  onCancel: (b: BookingWithRoom) => void;
  onBookRoom: (roomId: number) => void;
  mode: 'list' | 'plan';
  setMode: (m: 'list' | 'plan') => void;
}) {
  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [detailRoom, setDetailRoom] = useState<Room | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const roomNames = Array.from(new Set(bookings.map((b) => b.roomName))).sort();
  const filtered = bookings
    .filter((b) => roomFilter === 'all' || b.roomName === roomFilter)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  // Group by calendar day (in the viewer's local timezone).
  const groups: { key: string; label: string; items: BookingWithRoom[] }[] = [];
  for (const b of filtered) {
    const d = new Date(b.startTime);
    const key = d.toDateString();
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, label: fmtDateLong(d), items: [] };
      groups.push(g);
    }
    g.items.push(b);
  }

  const freeCount = rooms.filter((r) => !roomStatusNow(r.id, bookings, now).busy).length;

  return (
    <div className="panel">
      <div className="allbk-head">
        <h2>All bookings</h2>
        <span className="allbk-count">
          {mode === 'plan' ? `${freeCount}/${rooms.length} free` : filtered.length}
        </span>
        <div className="spacer" />
        <div className="view-toggle sub">
          <button className={mode === 'plan' ? 'active' : ''} onClick={() => setMode('plan')}>
            <MapIcon />
            Floor plan
          </button>
          <button className={mode === 'list' ? 'active' : ''} onClick={() => setMode('list')}>
            <LayoutList />
            List
          </button>
        </div>
        {mode === 'list' && (
          <label className="field" style={{ minWidth: 170 }}>
            Filter by room
            <select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)}>
              <option value="all">All rooms</option>
              {roomNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {mode === 'plan' ? (
        <FloorPlan rooms={rooms} bookings={bookings} now={now} onPick={setDetailRoom} />
      ) : filtered.length === 0 ? (
        <div className="empty">
          <CalendarX />
          No upcoming bookings yet.
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.key} className="allbk-group">
            <div className="allbk-date">
              <CalendarDays />
              {g.label}
            </div>
            <div className="mybk-list">
              {g.items.map((b) => {
                const s = new Date(b.startTime);
                const e = new Date(b.endTime);
                const mine = b.bookedByEmail.toLowerCase() === identityEmail.toLowerCase();
                return (
                  <div key={b.id} className="mybk-row">
                    <div className="allbk-time">
                      {fmtTime(s)} – {fmtTime(e)}
                    </div>
                    <span className="allbk-room" style={{ background: roomColor(b.roomId) }}>
                      {b.roomName}
                    </span>
                    <div className="info">
                      <div className="t">{b.title}</div>
                      <div className="s" title={b.attendees.join(', ')}>
                        {mine ? 'You' : b.bookedByName}
                        {b.attendees.length > 0 &&
                          ` · ${b.attendees.length} guest${b.attendees.length === 1 ? '' : 's'}`}
                      </div>
                    </div>
                    {mine && (
                      <div className="mybk-actions">
                        <button className="btn" onClick={() => onEdit(b)}>
                          <Pencil />
                          Edit
                        </button>
                        <button className="btn btn-danger" onClick={() => onCancel(b)}>
                          <Trash2 />
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      {detailRoom && (
        <RoomDetail
          room={detailRoom}
          bookings={bookings.filter((b) => b.roomId === detailRoom.id)}
          now={now}
          onClose={() => setDetailRoom(null)}
          onBook={() => {
            const id = detailRoom.id;
            setDetailRoom(null);
            onBookRoom(id);
          }}
        />
      )}
    </div>
  );
}

// ---- Floor plan (solid colour tiles) ------------------------------------
// One big tile per room, green when free and red when in use, readable at a glance.
function FloorPlan({
  rooms,
  bookings,
  now,
  onPick,
}: {
  rooms: Room[];
  bookings: BookingWithRoom[];
  now: Date;
  onPick: (room: Room) => void;
}) {
  return (
    <div>
      <div className="fp-legend">
        <span>
          <span className="fp-dot free" /> Free
        </span>
        <span>
          <span className="fp-dot busy" /> In use
        </span>
        <span className="plan-asof">Updated {fmtTime(now)}</span>
      </div>

      <div className="fp-grid">
        {rooms.map((r) => {
          const st = roomStatusNow(r.id, bookings, now);
          return (
            <button key={r.id} className={`fp-tile ${st.busy ? 'busy' : 'free'}`} onClick={() => onPick(r)}>
              <span className="fp-name">{r.name}</span>
              <span className="fp-seats">
                <Users /> {r.capacity} {r.capacity === 1 ? 'seat' : 'seats'}
              </span>
              <span className="fp-status">
                {st.busy ? `In use until ${fmtTime(new Date(st.until!))}` : 'Free now'}
              </span>
              {st.busy && st.title && <span className="fp-meeting">{st.title}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- Room detail (from the floor plan) ----------------------------------
function RoomDetail({
  room,
  bookings,
  now,
  onClose,
  onBook,
}: {
  room: Room;
  bookings: BookingWithRoom[];
  now: Date;
  onClose: () => void;
  onBook: () => void;
}) {
  const st = roomStatusNow(room.id, bookings, now);
  const upcoming = bookings
    .slice()
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .slice(0, 6);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className="dot"
            style={{ width: 12, height: 12, borderRadius: 4, background: roomColor(room.id) }}
          />
          {room.name}
        </h3>
        <p className="sub">
          {room.capacity} seats{room.amenities ? ` · ${room.amenities}` : ''}
        </p>

        <div className={`room-status ${st.busy ? 'busy' : 'free'}`}>
          {st.busy ? (
            <>
              <DoorOpen /> In use until {fmtTime(new Date(st.until!))}
            </>
          ) : (
            <>
              <Check /> Free right now
            </>
          )}
        </div>

        <div className="field" style={{ marginTop: 16 }}>
          Upcoming bookings
        </div>
        {upcoming.length === 0 ? (
          <div className="empty" style={{ padding: 16 }}>
            No upcoming bookings.
          </div>
        ) : (
          <div className="mybk-list" style={{ marginTop: 6 }}>
            {upcoming.map((b) => {
              const s = new Date(b.startTime);
              const e = new Date(b.endTime);
              return (
                <div key={b.id} className="mybk-row">
                  <div className="info">
                    <div className="t">{b.title}</div>
                    <div className="s">
                      {fmtDateLong(s)}, {fmtTime(s)}–{fmtTime(e)} · {b.bookedByName}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          <div className="spacer" />
          <button className="btn btn-primary" onClick={onBook}>
            <Plus />
            Book this room
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Admin: manage rooms ------------------------------------------------
interface RoomDraft {
  name: string;
  capacity: string;
  amenities: string;
}

function AdminRooms({
  rooms,
  requesterEmail,
  onChanged,
  showToast,
}: {
  rooms: Room[];
  requesterEmail: string;
  onChanged: () => void;
  showToast: (msg: string, kind?: 'ok' | 'err') => void;
}) {
  const toDraft = (r: Room): RoomDraft => ({
    name: r.name,
    capacity: String(r.capacity),
    amenities: r.amenities,
  });
  const [drafts, setDrafts] = useState<Record<number, RoomDraft>>(() =>
    Object.fromEntries(rooms.map((r) => [r.id, toDraft(r)]))
  );
  const [neu, setNeu] = useState<RoomDraft>({ name: '', capacity: '4', amenities: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDrafts(Object.fromEntries(rooms.map((r) => [r.id, toDraft(r)])));
  }, [rooms]);

  const setDraft = (id: number, patch: Partial<RoomDraft>) =>
    setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));

  const save = async (id: number) => {
    const d = drafts[id];
    setBusy(true);
    const res = await fetch(`/api/rooms/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterEmail, name: d.name, capacity: Number(d.capacity), amenities: d.amenities }),
    });
    setBusy(false);
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      showToast(e.error ?? 'Failed to save room.', 'err');
      return;
    }
    showToast('Room saved.');
    onChanged();
  };

  const remove = async (id: number, name: string) => {
    if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
    setBusy(true);
    const res = await fetch(`/api/rooms/${id}?email=${encodeURIComponent(requesterEmail)}`, {
      method: 'DELETE',
    });
    setBusy(false);
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      showToast(e.error ?? 'Failed to delete room.', 'err');
      return;
    }
    showToast('Room deleted.');
    onChanged();
  };

  const add = async () => {
    if (!neu.name.trim()) return showToast('Enter a room name.', 'err');
    setBusy(true);
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requesterEmail, name: neu.name, capacity: Number(neu.capacity), amenities: neu.amenities }),
    });
    setBusy(false);
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      showToast(e.error ?? 'Failed to add room.', 'err');
      return;
    }
    showToast('Room added.');
    setNeu({ name: '', capacity: '4', amenities: '' });
    onChanged();
  };

  return (
    <div className="panel">
      <h2>Manage rooms</h2>
      <div className="admin-head">
        <span>Name</span>
        <span>Seats</span>
        <span>Amenities</span>
        <span />
      </div>

      {rooms.map((r) => {
        const d = drafts[r.id] ?? toDraft(r);
        return (
          <div key={r.id} className="admin-row">
            <input value={d.name} onChange={(e) => setDraft(r.id, { name: e.target.value })} />
            <input
              type="number"
              min={1}
              value={d.capacity}
              onChange={(e) => setDraft(r.id, { capacity: e.target.value })}
            />
            <input
              value={d.amenities}
              placeholder="Projector, Whiteboard…"
              onChange={(e) => setDraft(r.id, { amenities: e.target.value })}
            />
            <div className="admin-actions">
              <button className="btn" disabled={busy} onClick={() => save(r.id)}>
                Save
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={() => remove(r.id, r.name)}>
                Delete
              </button>
            </div>
          </div>
        );
      })}

      <div className="admin-row admin-new">
        <input
          value={neu.name}
          placeholder="New room name"
          onChange={(e) => setNeu({ ...neu, name: e.target.value })}
        />
        <input
          type="number"
          min={1}
          value={neu.capacity}
          onChange={(e) => setNeu({ ...neu, capacity: e.target.value })}
        />
        <input
          value={neu.amenities}
          placeholder="Amenities (comma separated)"
          onChange={(e) => setNeu({ ...neu, amenities: e.target.value })}
        />
        <div className="admin-actions">
          <button className="btn btn-primary" disabled={busy} onClick={add}>
            + Add room
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- Live "now" indicator line ------------------------------------------
function NowLine() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const dayStartMin = DAY_START * 60;
  const dayEndMin = DAY_END * 60;
  if (minutes < dayStartMin || minutes > dayEndMin) return null;
  const top = ((minutes - dayStartMin) / 60) * HOUR_PX;
  return <div className="now-line" style={{ top: `${top}px` }} aria-hidden />;
}

// ---- Booking block on the calendar --------------------------------------
function BookingBlock({
  booking,
  mine,
  onClick,
}: {
  booking: BookingWithRoom;
  mine: boolean;
  onClick: () => void;
}) {
  const start = new Date(booking.startTime);
  const end = new Date(booking.endTime);
  const startMinutes = start.getHours() * 60 + start.getMinutes();
  const endMinutes = end.getHours() * 60 + end.getMinutes();
  const dayStartMin = DAY_START * 60;

  const top = ((startMinutes - dayStartMin) / 60) * HOUR_PX;
  const height = Math.max(((endMinutes - startMinutes) / 60) * HOUR_PX - 2, 18);

  return (
    <div
      className={`booking-block${mine ? ' mine' : ''}`}
      style={{ top: `${top}px`, height: `${height}px` }}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`${booking.title} — ${fmtTime(start)}–${fmtTime(end)} (${booking.bookedByName})`}
    >
      <div className="bk-title">{booking.title}</div>
      <div className="bk-time">
        {fmtTime(start)}–{fmtTime(end)}
      </div>
      <div className="bk-who">{mine ? 'You' : booking.bookedByName}</div>
    </div>
  );
}

// ---- Create/edit modal ---------------------------------------------------
function BookingModal({
  form,
  rooms,
  staff,
  organizerEmail,
  isEdit,
  onClose,
  onSubmit,
}: {
  form: FormState;
  rooms: Room[];
  staff: StaffMember[];
  organizerEmail: string;
  isEdit: boolean;
  onClose: () => void;
  onSubmit: (f: FormState) => Promise<string | null>;
}) {
  const [state, setState] = useState<FormState>(form);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [externalInput, setExternalInput] = useState('');
  const [staffQuery, setStaffQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Close the staff dropdown when clicking anywhere outside it.
  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [pickerOpen]);

  const selectedRoom = rooms.find((r) => r.id === state.roomId) ?? null;
  const headcount = 1 + state.attendees.length; // organiser + attendees
  const overCapacity = selectedRoom != null && headcount > selectedRoom.capacity;

  const attendeeSet = new Set(state.attendees.map((a) => a.toLowerCase()));
  // Everyone except the organiser, filtered by the search box (name or email).
  const otherStaff = staff.filter((s) => s.email.toLowerCase() !== organizerEmail.toLowerCase());
  const q = staffQuery.trim().toLowerCase();
  const shownStaff = otherStaff.filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
  );
  const staffName = (email: string) =>
    staff.find((s) => s.email.toLowerCase() === email.toLowerCase())?.name;

  const addAttendees = (emails: string[]) => {
    setState((s) => {
      const have = new Set(s.attendees.map((a) => a.toLowerCase()));
      const next = [...s.attendees];
      for (const e of emails) {
        const v = e.trim();
        if (v && !have.has(v.toLowerCase())) {
          have.add(v.toLowerCase());
          next.push(v);
        }
      }
      return { ...s, attendees: next };
    });
  };

  const removeAttendee = (email: string) =>
    setState((s) => ({
      ...s,
      attendees: s.attendees.filter((a) => a.toLowerCase() !== email.toLowerCase()),
    }));

  const toggleStaff = (email: string) =>
    attendeeSet.has(email.toLowerCase()) ? removeAttendee(email) : addAttendees([email]);

  // "All staff": selects everyone, or clears all staff (keeping external guests) if all are in.
  const pickedStaff = otherStaff.filter((m) => attendeeSet.has(m.email.toLowerCase())).length;
  const allPicked = otherStaff.length > 0 && pickedStaff === otherStaff.length;
  const toggleAllStaff = () => {
    if (allPicked) {
      const staffSet = new Set(otherStaff.map((m) => m.email.toLowerCase()));
      setState((s) => ({ ...s, attendees: s.attendees.filter((a) => !staffSet.has(a.toLowerCase())) }));
    } else {
      addAttendees(otherStaff.map((m) => m.email));
    }
  };

  const addExternal = () => {
    const emails = parseAttendees(externalInput);
    const bad = emails.find((e) => !isEmail(e));
    if (bad) {
      setErr(`"${bad}" is not a valid email address.`);
      return;
    }
    addAttendees(emails);
    setExternalInput('');
    setErr('');
  };

  const submit = async () => {
    setErr('');
    if (!state.title.trim()) return setErr('Please enter a meeting title.');
    if (new Date(state.end) <= new Date(state.start)) return setErr('End time must be after the start time.');
    if (overCapacity && selectedRoom) {
      return setErr(
        `${selectedRoom.name} seats ${selectedRoom.capacity}. Remove attendees or pick a larger room.`
      );
    }
    setSaving(true);
    const error = await onSubmit(state);
    setSaving(false);
    if (error) setErr(error);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{isEdit ? 'Edit booking' : 'Book a room'}</h3>
        <p className="sub">{isEdit ? 'Update the details of your booking.' : 'Reserve a room for your meeting.'}</p>
        <div className="form-grid">
          <label className="field">
            Meeting title
            <input
              type="text"
              value={state.title}
              placeholder="e.g. Weekly team sync"
              autoFocus
              onChange={(e) => setState({ ...state, title: e.target.value })}
            />
          </label>
          <label className="field">
            Room
            <select value={state.roomId} onChange={(e) => setState({ ...state, roomId: Number(e.target.value) })}>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} (seats {r.capacity})
                </option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label className="field">
              Start
              <input
                type="datetime-local"
                value={state.start}
                onChange={(e) => setState({ ...state, start: e.target.value })}
              />
            </label>
            <label className="field">
              End
              <input
                type="datetime-local"
                value={state.end}
                onChange={(e) => setState({ ...state, end: e.target.value })}
              />
            </label>
          </div>

          <div className="field">
            Attendees (optional)
            {state.attendees.length > 0 && (
              <div className="chips">
                {allPicked && (
                  <span className="chip-token">
                    All staff ({otherStaff.length})
                    <button type="button" className="chip-x" aria-label="Remove all staff" onClick={toggleAllStaff}>
                      ×
                    </button>
                  </span>
                )}
                {/* With everyone selected, one "All staff" chip replaces the individual staff chips. */}
                {state.attendees.filter((a) => !(allPicked && staffName(a))).map((a) => {
                  const name = staffName(a);
                  const external = !name;
                  return (
                    <span key={a} className={`chip-token${external ? ' external' : ''}`} title={a}>
                      {name ?? a}
                      {external && <span className="chip-tag">external</span>}
                      <button
                        type="button"
                        className="chip-x"
                        aria-label={`Remove ${a}`}
                        onClick={() => removeAttendee(a)}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            {otherStaff.length > 0 && (
              <div className="staff-pick" ref={pickerRef}>
                <button
                  type="button"
                  className={`staff-trigger${pickerOpen ? ' open' : ''}`}
                  aria-expanded={pickerOpen}
                  onClick={() => setPickerOpen((o) => !o)}
                >
                  <Users />
                  <span className="staff-trigger-text">
                    {allPicked
                      ? 'All staff selected'
                      : pickedStaff > 0
                        ? `${pickedStaff} staff selected`
                        : 'Select staff'}
                  </span>
                  <ChevronDown className="staff-chevron" />
                </button>

                {pickerOpen && (
                  <div className="staff-menu">
                    <input
                      type="text"
                      autoFocus
                      value={staffQuery}
                      placeholder="Search staff by name"
                      onChange={(e) => setStaffQuery(e.target.value)}
                    />
                    <div className="staff-list">
                      {!q && (
                        <label className={`staff-row all${allPicked ? ' on' : ''}`}>
                          <input
                            type="checkbox"
                            checked={allPicked}
                            ref={(el) => {
                              if (el) el.indeterminate = pickedStaff > 0 && !allPicked;
                            }}
                            onChange={toggleAllStaff}
                          />
                          <span className="avatar sm all">
                            <Users />
                          </span>
                          <span className="staff-who">
                            <span className="staff-name">All staff</span>
                            <span className="staff-email">{otherStaff.length} people</span>
                          </span>
                        </label>
                      )}
                      {shownStaff.map((m) => {
                        const on = attendeeSet.has(m.email.toLowerCase());
                        return (
                          <label key={m.email} className={`staff-row${on ? ' on' : ''}`}>
                            <input type="checkbox" checked={on} onChange={() => toggleStaff(m.email)} />
                            <span className="avatar sm">{initials(m.name)}</span>
                            <span className="staff-who">
                              <span className="staff-name">{m.name}</span>
                              <span className="staff-email">{m.email}</span>
                            </span>
                          </label>
                        );
                      })}
                      {shownStaff.length === 0 && <div className="staff-empty">No staff match “{staffQuery}”</div>}
                    </div>
                    <button type="button" className="btn btn-primary staff-done" onClick={() => setPickerOpen(false)}>
                      Done
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="attendee-external">
              <input
                type="email"
                value={externalInput}
                placeholder="Add external guest by email"
                onChange={(e) => setExternalInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addExternal();
                  }
                }}
              />
              <button type="button" className="btn" onClick={addExternal}>
                Add
              </button>
            </div>
            {selectedRoom && (
              <span className={`capacity-hint${overCapacity ? ' over' : ''}`}>
                {headcount} of {selectedRoom.capacity} seats used
                {overCapacity ? ' — over capacity' : ''}
              </span>
            )}
          </div>

          {!isEdit && (
            <div className="form-row">
              <label className="field">
                Repeat
                <select
                  value={state.repeat}
                  onChange={(e) => setState({ ...state, repeat: e.target.value as FormState['repeat'] })}
                >
                  <option value="none">Does not repeat</option>
                  <option value="daily">Every day</option>
                  <option value="weekly">Every week</option>
                </select>
              </label>
              {state.repeat !== 'none' && (
                <label className="field">
                  Occurrences
                  <input
                    type="number"
                    min={2}
                    max={26}
                    value={state.repeatCount}
                    onChange={(e) =>
                      setState({
                        ...state,
                        repeatCount: Math.max(2, Math.min(26, Number(e.target.value) || 2)),
                      })
                    }
                  />
                </label>
              )}
            </div>
          )}

          {err && <div className="form-error">{err}</div>}
        </div>
        <div className="modal-actions">
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <div className="spacer" />
          <button className="btn btn-primary" onClick={submit} disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Book room'}
          </button>
        </div>
      </div>
    </div>
  );
}
