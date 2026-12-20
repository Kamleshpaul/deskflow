import { AlertTriangle, Copy, RotateCw, Trash2 } from 'lucide-react';

import { seatKey } from './useBuilderState';
import { SEAT_AMENITIES } from '../../types/room';
import type { Seat, SeatKind } from '../../types/room';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface InspectorProps {
    seats: Seat[];
    selectedSeats: Seat[];
    duplicateLabels: string[];
    onUpdate: (id: string, patch: Partial<Omit<Seat, 'id'>>) => void;
    onDelete: () => void;
    onDuplicate: () => void;
    onRotate: () => void;
    className?: string;
}

export default function Inspector({
    seats,
    selectedSeats,
    duplicateLabels,
    onUpdate,
    onDelete,
    onDuplicate,
    onRotate,
    className,
}: InspectorProps) {
    const single = selectedSeats.length === 1 ? selectedSeats[0] : null;
    const activeCount = seats.filter((seat) => seat.is_active).length;

    return (
        <Card className={`flex flex-col ${className ?? ''}`} aria-label="Seat inspector">
            <CardHeader>
                <CardTitle className="flex items-center justify-between gap-2">
                    Inspector
                    <Badge variant="secondary" className="font-normal">
                        {selectedSeats.length === 0
                            ? 'Nothing selected'
                            : selectedSeats.length === 1
                              ? '1 seat'
                              : `${selectedSeats.length} seats`}
                    </Badge>
                </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-4">
                {duplicateLabels.length > 0 && (
                    <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-2 text-xs text-warning-foreground dark:text-warning">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        <span>Duplicate labels: {duplicateLabels.join(', ')}</span>
                    </p>
                )}

                {single ? (
                    <SeatFields
                        seat={single}
                        duplicateLabel={duplicateLabels.some(
                            (label) => label.toLowerCase() === single.label.trim().toLowerCase(),
                        )}
                        onUpdate={onUpdate}
                    />
                ) : selectedSeats.length > 1 ? (
                    <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                        {selectedSeats.length} seats selected. Use the toolbar to duplicate, rotate or delete the
                        selection.
                    </p>
                ) : (
                    <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                        <p>Select a seat to edit its properties.</p>
                        <p className="mt-1">
                            {seats.length} seats · {activeCount} active · {seats.length - activeCount} inactive
                        </p>
                    </div>
                )}

                {selectedSeats.length > 0 && (
                    <div className="mt-auto flex flex-wrap gap-1.5">
                        <Button variant="outline" size="sm" onClick={onRotate}>
                            <RotateCw /> Rotate
                        </Button>
                        <Button variant="outline" size="sm" onClick={onDuplicate}>
                            <Copy /> Duplicate
                        </Button>
                        <Button variant="destructive" size="sm" onClick={onDelete}>
                            <Trash2 /> Delete
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

interface SeatFieldsProps {
    seat: Seat;
    duplicateLabel: boolean;
    onUpdate: (id: string, patch: Partial<Omit<Seat, 'id'>>) => void;
}

function SeatFields({ seat, duplicateLabel, onUpdate }: SeatFieldsProps) {
    const id = seatKey(seat);

    const toggleAmenity = (amenity: string) => {
        const amenities = seat.amenities.includes(amenity)
            ? seat.amenities.filter((item) => item !== amenity)
            : [...seat.amenities, amenity];
        onUpdate(id, { amenities });
    };

    return (
        <>
            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`seat-label-${id}`}>Label</Label>
                <Input
                    id={`seat-label-${id}`}
                    value={seat.label}
                    onChange={(event) => onUpdate(id, { label: event.target.value })}
                    aria-invalid={duplicateLabel}
                />
                {duplicateLabel && (
                    <p className="text-xs text-warning-foreground dark:text-warning">
                        This label is already used by another seat.
                    </p>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <Label htmlFor={`seat-kind-${id}`}>Kind</Label>
                <Select value={seat.kind} onValueChange={(value) => onUpdate(id, { kind: value as SeatKind })}>
                    <SelectTrigger id={`seat-kind-${id}`} className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="desk">Desk</SelectItem>
                        <SelectItem value="standing">Standing desk</SelectItem>
                        <SelectItem value="room">Meeting room</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1 text-sm font-medium">Amenities</legend>
                <div className="grid grid-cols-2 gap-1.5">
                    {SEAT_AMENITIES.map((amenity) => (
                        <Label
                            key={amenity}
                            htmlFor={`seat-amenity-${id}-${amenity}`}
                            className="gap-2 text-sm font-normal capitalize text-muted-foreground"
                        >
                            <Checkbox
                                id={`seat-amenity-${id}-${amenity}`}
                                checked={seat.amenities.includes(amenity)}
                                onCheckedChange={() => toggleAmenity(amenity)}
                            />
                            {amenity}
                        </Label>
                    ))}
                </div>
            </fieldset>

            <Label htmlFor={`seat-active-${id}`} className="gap-2 text-sm font-normal text-muted-foreground">
                <Checkbox
                    id={`seat-active-${id}`}
                    checked={seat.is_active}
                    onCheckedChange={(value) => onUpdate(id, { is_active: value === true })}
                />
                Active (bookable)
            </Label>

            <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground">
                <div>
                    <dt>X</dt>
                    <dd className="font-medium text-foreground">{seat.x.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Y</dt>
                    <dd className="font-medium text-foreground">{seat.y.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Width</dt>
                    <dd className="font-medium text-foreground">{seat.w.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Height</dt>
                    <dd className="font-medium text-foreground">{seat.h.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Rotation</dt>
                    <dd className="font-medium text-foreground">{seat.rotation}°</dd>
                </div>
                <div>
                    <dt>ID</dt>
                    <dd className="truncate font-medium text-foreground">{String(seat.id)}</dd>
                </div>
            </dl>
        </>
    );
}
