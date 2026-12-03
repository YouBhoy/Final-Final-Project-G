import { useEffect, useState, useCallback } from 'react';
import { workHoursService } from '@spartan-g/shared-services';
import { useAuth } from '../../hooks/useAuth';
import { WorkHoursScheduleDocument } from '@spartan-g/shared-types';
import { workHoursRepository } from '@spartan-g/shared-services';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Helper function to convert 24-hour time to 12-hour AM/PM format
function formatTimeTo12Hour(time24: string): string {
  const [hours, minutes] = time24.split(':');
  const hour = parseInt(hours, 10);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minutes} ${ampm}`;
}

export function FacilitatorWorkHoursPage() {
  const [schedules, setSchedules] = useState<(WorkHoursScheduleDocument & { id: string })[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editingDay, setEditingDay] = useState<number | null>(null);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('17:00');
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();

  const loadSchedules = useCallback(async () => {
    if (!user) return;
    try {
      const data = await workHoursService.getSchedule(user.uid, user.role);
      setSchedules(data);
    } catch (error) {
      console.error('Failed to load work hours:', error);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  const handleToggleDay = async (dayOfWeek: number) => {
    if (!user) return;
    
    const existing = schedules.find(s => s.dayOfWeek === dayOfWeek);
    
    try {
      if (existing) {
        await workHoursService.toggleSchedule(existing.id, !existing.isActive, user.role);
      } else {
        setEditingDay(dayOfWeek);
        setStartTime('09:00');
        setEndTime('17:00');
        return;
      }
      await loadSchedules();
    } catch (error) {
      console.error('Failed to toggle day:', error);
      alert(error instanceof Error ? error.message : 'Failed to toggle day');
    }
  };

  const handleSaveTime = async (dayOfWeek: number) => {
    if (!user) return;
    setSaving(true);
    try {
      const existing = schedules.find(s => s.dayOfWeek === dayOfWeek);
      if (existing) {
        await workHoursService.updateScheduleEntry(existing.id, {
          startTime,
          endTime,
          isActive: true,
        } as Partial<WorkHoursScheduleDocument>, user.role);
      } else {
        await workHoursService.createScheduleEntry({
          facilitatorId: user.uid,
          dayOfWeek,
          startTime,
          endTime,
        }, user.role);
      }
      await loadSchedules();
      setEditingDay(null);
    } catch (error) {
      console.error('Failed to save work hours:', error);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (dayOfWeek: number) => {
    const existing = schedules.find(s => s.dayOfWeek === dayOfWeek);
    setStartTime(existing?.startTime || '09:00');
    setEndTime(existing?.endTime || '17:00');
    setEditingDay(dayOfWeek);
  };

  if (isLoading) {
    return <div className="text-center py-12 text-gray-500">Loading work hours...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-lg shadow-sm border p-6">
        <h1 className="text-xl font-semibold text-gray-900 mb-2">Work Hours</h1>
        <p className="text-sm text-gray-500 mb-6">
          Set your weekly availability. Students can book appointments during active hours.
        </p>

        <div className="space-y-3">
          {DAYS.map((day, index) => {
            const schedule = schedules.find(s => s.dayOfWeek === index);
            const isActive = schedule?.isActive ?? false;
            const isEditing = editingDay === index;

            return (
              <div key={index} className="surface-row work-hours-day-row flex items-center gap-4 p-3 border rounded-lg">
                <button
                  aria-label={day+" availability"}
                  aria-pressed={isActive}
                  onClick={() => handleToggleDay(index)}
                  className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                    isActive ? 'bg-white border-white text-[#7a0c16]' : 'border-white/60'
                  }`}
                >
                  {isActive && (
                    <svg className="w-3 h-3 text-[#7a0c16]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>

                <span className={`w-28 font-medium text-sm ${isActive ? 'text-gray-900' : 'text-gray-400'}`}>
                  {day}
                </span>

                {isEditing ? (
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="surface-input border rounded px-2 py-1 text-sm"
                    />
                    <span className="text-gray-500">to</span>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="surface-input border rounded px-2 py-1 text-sm"
                    />
                    <button
                      onClick={() => handleSaveTime(index)}
                      disabled={saving}
                      className="portal-button portal-button-primary px-3 py-1 text-xs disabled:opacity-60"
                    >
                      {saving ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      onClick={() => setEditingDay(null)}
                      className="portal-button portal-button-outline px-3 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <span className={`flex-1 text-sm ${isActive ? 'text-gray-600' : 'text-gray-400 italic'}`}>
                    {isActive ? `${formatTimeTo12Hour(schedule?.startTime || '09:00')} - ${formatTimeTo12Hour(schedule?.endTime || '17:00')}` : 'Inactive'}
                  </span>
                )}

                {!isEditing && (
                  <button
                    onClick={() => startEdit(index)}
                    className="portal-button portal-button-outline work-hours-edit px-3 py-1 text-xs"
                  >
                    {isActive ? 'Edit' : 'Set Hours'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
