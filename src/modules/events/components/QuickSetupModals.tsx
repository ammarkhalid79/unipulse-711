import React, { useState } from 'react';
import { Button, Input, Modal, useToast } from '../../../shared/ui';
import { getReadableErrorMessage } from '../../../shared/firebase';
import type { SocietyDocument, VenueDocument } from '../../../shared/types';
import { createQuickSociety, createQuickVenue } from '../services/eventService';

export function QuickVenueModal({
  isOpen,
  onClose,
  actorUid,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  actorUid: string;
  onCreated: (venue: VenueDocument) => void;
}) {
  const { success, error } = useToast();
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState('200');
  const [location, setLocation] = useState('');
  const [facilities, setFacilities] = useState('Projector, Audio System, Air Conditioning');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await createQuickVenue(actorUid, {
        name,
        capacity: Number(capacity),
        location,
        facilities: facilities
          .split(',')
          .map((f) => f.trim())
          .filter(Boolean),
      });
      success('Venue added', `${created.name} is now available for event booking.`);
      onCreated(created);
      setName('');
      setLocation('');
      onClose();
    } catch (err) {
      error('Could not add venue', getReadableErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add Campus Venue"
      description="Create an auditorium, hall, or lab for event selection."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <Input
          label="Venue Name"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. Main Auditorium"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Seating Capacity"
            type="number"
            required
            min={1}
            max={50000}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
          <Input
            label="Campus Location"
            maxLength={160}
            placeholder="e.g. Academic Block A"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
        <Input
          label="Facilities (comma-separated)"
          value={facilities}
          onChange={(e) => setFacilities(e.target.value)}
          placeholder="Projector, Microphone, Wi-Fi"
        />
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={saving}>
            Create Venue
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function QuickSocietyModal({
  isOpen,
  onClose,
  actorUid,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  actorUid: string;
  onCreated: (society: SocietyDocument) => void;
}) {
  const { success, error } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await createQuickSociety(actorUid, { name, description });
      success('Society created', `${created.name} is ready to host events.`);
      onCreated(created);
      setName('');
      setDescription('');
      onClose();
    } catch (err) {
      error('Could not create society', getReadableErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Register Student Society"
      description="Add an approved university society or academic chapter."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <Input
          label="Society Name"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. ACM Student Chapter"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-slate-700">Description</label>
          <textarea
            rows={3}
            maxLength={600}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief mission and scope of the society..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={saving}>
            Create Society
          </Button>
        </div>
      </form>
    </Modal>
  );
}
