import { seatKey } from './useBuilderState';
import { SEAT_AMENITIES } from '../../types/floor';
import type { Seat, SeatKind } from '../../types/floor';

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

const FIELD =
    'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20';

const LABEL = 'text-xs font-medium text-slate-600';

const ACTION =
    'inline-flex flex-1 items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50';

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
        <aside
            className={`flex w-full flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 ${className ?? ''}`}
            aria-label="Seat inspector"
        >
            <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Inspector</h2>
                <span className="text-xs text-slate-400">
                    {selectedSeats.length === 0
                        ? 'Nothing selected'
                        : selectedSeats.length === 1
                          ? '1 seat'
                          : `${selectedSeats.length} seats`}
                </span>
            </div>

            {duplicateLabels.length > 0 && (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                    Duplicate labels: {duplicateLabels.join(', ')}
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
                <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
                    {selectedSeats.length} seats selected. Use the toolbar to duplicate, rotate or delete the selection.
                </p>
            ) : (
                <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                    <p>Select a seat to edit its properties.</p>
                    <p className="mt-1">
                        {seats.length} seats · {activeCount} active · {seats.length - activeCount} inactive
                    </p>
                </div>
            )}

            {selectedSeats.length > 0 && (
                <div className="flex gap-2">
                    <button type="button" onClick={onRotate} className={ACTION}>
                        Rotate
                    </button>
                    <button type="button" onClick={onDuplicate} className={ACTION}>
                        Duplicate
                    </button>
                    <button
                        type="button"
                        onClick={onDelete}
                        className={`${ACTION} border-rose-200 text-rose-600 hover:bg-rose-50`}
                    >
                        Delete
                    </button>
                </div>
            )}
        </aside>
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
                <label className={LABEL} htmlFor={`seat-label-${id}`}>
                    Label
                </label>
                <input
                    id={`seat-label-${id}`}
                    value={seat.label}
                    onChange={(event) => onUpdate(id, { label: event.target.value })}
                    className={FIELD}
                />
                {duplicateLabel && (
                    <p className="text-xs text-amber-700">This label is already used by another seat.</p>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <label className={LABEL} htmlFor={`seat-kind-${id}`}>
                    Kind
                </label>
                <select
                    id={`seat-kind-${id}`}
                    value={seat.kind}
                    onChange={(event) => onUpdate(id, { kind: event.target.value as SeatKind })}
                    className={FIELD}
                >
                    <option value="desk">Desk</option>
                    <option value="standing">Standing desk</option>
                    <option value="room">Room</option>
                </select>
            </div>

            <fieldset className="flex flex-col gap-1.5">
                <legend className={LABEL}>Amenities</legend>
                <div className="grid grid-cols-2 gap-1.5">
                    {SEAT_AMENITIES.map((amenity) => (
                        <label
                            key={amenity}
                            className="inline-flex items-center gap-2 text-sm capitalize text-slate-700"
                        >
                            <input
                                type="checkbox"
                                checked={seat.amenities.includes(amenity)}
                                onChange={() => toggleAmenity(amenity)}
                                className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                            />
                            {amenity}
                        </label>
                    ))}
                </div>
            </fieldset>

            <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                    type="checkbox"
                    checked={seat.is_active}
                    onChange={(event) => onUpdate(id, { is_active: event.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
                />
                Active (bookable)
            </label>

            <dl className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-500">
                <div>
                    <dt>X</dt>
                    <dd className="font-medium text-slate-700">{seat.x.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Y</dt>
                    <dd className="font-medium text-slate-700">{seat.y.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Width</dt>
                    <dd className="font-medium text-slate-700">{seat.w.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Height</dt>
                    <dd className="font-medium text-slate-700">{seat.h.toFixed(1)}%</dd>
                </div>
                <div>
                    <dt>Rotation</dt>
                    <dd className="font-medium text-slate-700">{seat.rotation}°</dd>
                </div>
                <div>
                    <dt>ID</dt>
                    <dd className="truncate font-medium text-slate-700">{String(seat.id)}</dd>
                </div>
            </dl>
        </>
    );
}
