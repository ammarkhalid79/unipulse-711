import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button, Input, Modal } from '../../../shared/ui';
import { COMMON_VENUE_FACILITIES, type VenueDocument, type VenueFormInput } from '../types';

export interface VenueFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialVenue?: VenueDocument | null;
  isSubmitting: boolean;
  onSubmit: (input: VenueFormInput) => Promise<void>;
}

export function VenueFormModal({
  isOpen,
  onClose,
  initialVenue,
  isSubmitting,
  onSubmit,
}: VenueFormModalProps) {
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('100');
  const [location, setLocation] = useState('');
  const [facilities, setFacilities] = useState<string[]>([]);
  const [customFacility, setCustomFacility] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCustomFacility('');
    if (initialVenue) {
      setName(initialVenue.name);
      setCapacity(String(initialVenue.capacity));
      setLocation(initialVenue.location ?? '');
      setFacilities(initialVenue.facilities ?? []);
    } else {
      setName('');
      setCapacity('120');
      setLocation('');
      setFacilities(['Projector', 'Audio System', 'Air Conditioning']);
    }
  }, [isOpen, initialVenue]);

  const toggleFacility = (facility: string) => {
    setFacilities((prev) =>
      prev.includes(facility) ? prev.filter((f) => f !== facility) : [...prev, facility]
    );
  };

  const addCustomFacility = () => {
    const clean = customFacility.trim().slice(0, 100);
    if (!clean) return;
    if (!facilities.includes(clean)) {
      setFacilities((prev) => [...prev, clean]);
    }
    setCustomFacility('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const capNum = Number(capacity);
    if (name.trim().length < 2) {
      setError('Venue name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(capNum) || capNum < 1 || capNum > 50000) {
      setError('Capacity must be between 1 and 50,000.');
      return;
    }

    try {
      await onSubmit({
        name,
        capacity: Math.trunc(capNum),
        location,
        facilities,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save venue.');
    }
  };

  const allFacilityOptions = Array.from(
    new Set([...COMMON_VENUE_FACILITIES, ...facilities])
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialVenue ? 'Edit Campus Venue' : 'Add Campus Venue'}
      description="Configure seating capacity, building location, and available facilities."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-8">
            <Input
              label="Venue Name"
              required
              minLength={2}
              maxLength={120}
              placeholder="e.g. Main Auditorium"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="sm:col-span-4">
            <Input
              label="Seating Capacity"
              type="number"
              required
              min={1}
              max={50000}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>
        </div>

        <Input
          label="Campus Location / Block"
          maxLength={160}
          placeholder="e.g. Academic Block A, Ground Floor"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />

        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-700">Facilities & Equipment</p>
          <div className="flex flex-wrap gap-2">
            {allFacilityOptions.map((item) => {
              const active = facilities.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleFacility(item)}
                  className={`min-h-[34px] px-3 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              maxLength={100}
              value={customFacility}
              onChange={(e) => setCustomFacility(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomFacility();
                }
              }}
              placeholder="Add custom facility..."
              className="flex-1 min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={addCustomFacility}
            >
              Add
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            {initialVenue ? 'Save Changes' : 'Create Venue'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
