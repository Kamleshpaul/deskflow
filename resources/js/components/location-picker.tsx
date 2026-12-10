import { router, usePage } from '@inertiajs/react';
import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { SharedProps } from '@/types/auth';

/**
 * The location you book in, in the top bar. Picking another one saves it to your membership, so
 * the dashboard's map and the book page show that location from then on, on every device.
 */
export default function LocationPicker() {
    const { locations, currentLocationId } = usePage<SharedProps>().props;
    const [saving, setSaving] = useState(false);

    if (!locations || locations.length === 0) {
        return null;
    }

    const current = locations.find((location) => location.id === currentLocationId) ?? locations[0];

    if (locations.length === 1) {
        return (
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="size-4 shrink-0" />
                <span className="truncate">{current.name}</span>
            </span>
        );
    }

    function choose(value: string) {
        const id = Number(value);
        if (id === current.id) {
            return;
        }

        const name = locations.find((location) => location.id === id)?.name ?? 'that location';
        setSaving(true);
        router.put(
            '/location',
            { location_id: id },
            {
                preserveScroll: true,
                onSuccess: () => toast.success(`You now book in ${name}.`),
                onError: () => toast.error('That location could not be saved.'),
                onFinish: () => setSaving(false),
            },
        );
    }

    return (
        <Select value={String(current.id)} onValueChange={choose} disabled={saving}>
            <SelectTrigger size="sm" aria-label="Your location" className="max-w-[12rem] gap-1.5 sm:max-w-[16rem]">
                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
                {locations.map((location) => (
                    <SelectItem key={location.id} value={String(location.id)}>
                        {location.name}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}
