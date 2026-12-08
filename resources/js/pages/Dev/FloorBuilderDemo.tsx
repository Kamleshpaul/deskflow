import { useState } from 'react';

import FloorCanvas from '../../components/floor/FloorCanvas';
import SeatBuilder from '../../components/floor/SeatBuilder';
import type { Seat, SeatKind, SeatStatus } from '../../types/floor';

function seat(
    id: number,
    label: string,
    kind: SeatKind,
    x: number,
    y: number,
    w: number,
    h: number,
    amenities: string[] = [],
): Seat {
    return { id, label, kind, x, y, w, h, rotation: 0, amenities, is_active: true };
}

const MOCK_SEATS: Seat[] = [
    seat(1, 'R-01', 'room', 4, 4, 26, 16, ['window']),
    seat(2, 'R-02', 'room', 70, 4, 26, 16),
    seat(3, 'A-01', 'desk', 6, 28, 9, 6, ['monitor', 'dock']),
    seat(4, 'A-02', 'desk', 17, 28, 9, 6, ['monitor']),
    seat(5, 'A-03', 'desk', 28, 28, 9, 6, ['dock']),
    seat(6, 'A-04', 'desk', 39, 28, 9, 6, ['monitor', 'dock']),
    seat(7, 'A-05', 'desk', 50, 28, 9, 6, ['window']),
    seat(8, 'A-06', 'desk', 61, 28, 9, 6),
    seat(9, 'A-07', 'desk', 6, 42, 9, 6, ['monitor']),
    seat(10, 'A-08', 'desk', 17, 42, 9, 6),
    seat(11, 'A-09', 'desk', 28, 42, 9, 6, ['dock']),
    seat(12, 'A-10', 'desk', 39, 42, 9, 6, ['monitor']),
    seat(13, 'A-11', 'desk', 50, 42, 9, 6),
    seat(14, 'A-12', 'desk', 61, 42, 9, 6, ['window']),
    seat(15, 'S-01', 'standing', 78, 28, 8, 5),
    seat(16, 'S-02', 'standing', 78, 40, 8, 5, ['standing']),
    seat(17, 'S-03', 'standing', 78, 52, 8, 5),
    seat(18, 'A-13', 'desk', 6, 62, 9, 6, ['monitor']),
    seat(19, 'A-14', 'desk', 17, 62, 9, 6),
    seat(20, 'A-15', 'desk', 28, 62, 9, 6),
];

const VIEW_STATUSES: Record<string, SeatStatus> = {
    '1': 'taken',
    '4': 'taken',
    '6': 'mine',
    '10': 'inactive',
    '15': 'taken',
    '17': 'inactive',
};

const BOOKED_BY: Record<string, string> = {
    '1': 'Lena Fischer',
    '4': 'Maya Chen',
    '6': 'You',
    '15': 'Priya Nair',
};

export default function FloorBuilderDemo() {
    const [lastSaved, setLastSaved] = useState<Seat[] | null>(null);
    const [pickedSeat, setPickedSeat] = useState<Seat | null>(null);

    return (
        <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 bg-slate-50 p-4 text-slate-900 sm:p-6">
            <header className="flex flex-col gap-1">
                <h1 className="text-xl font-semibold">Floor builder</h1>
                <p className="text-sm text-slate-500">
                    Seat interaction builder demo: place, drag, resize, rotate, multi-select and undo.
                </p>
            </header>

            <SeatBuilder
                initialSeats={MOCK_SEATS}
                planWidth={1200}
                planHeight={900}
                onSave={(seats) => setLastSaved(seats)}
            />

            <p className="text-xs text-slate-500">
                {lastSaved
                    ? `Last save handed ${lastSaved.length} seats to onSave (in the real admin page this PUTs the layout).`
                    : 'Nothing saved yet. Seats start as the mock layout above.'}
            </p>

            <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-1">
                    <h2 className="text-base font-semibold">Booking map (view mode)</h2>
                    <p className="text-sm text-slate-500">
                        Hover a seat to see its status and who booked it. Clicking a free seat selects it.
                    </p>
                </div>
                <FloorCanvas
                    seats={MOCK_SEATS}
                    mode="view"
                    planWidth={1200}
                    planHeight={900}
                    statusFor={(mockSeat) => VIEW_STATUSES[String(mockSeat.id)] ?? 'free'}
                    bookedByFor={(mockSeat) => BOOKED_BY[String(mockSeat.id)]}
                    onSeatClick={(mockSeat) => setPickedSeat(mockSeat)}
                />
                {pickedSeat && (
                    <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                        Selected {pickedSeat.label} for booking. In the real app this opens the confirm dialog.
                    </p>
                )}
            </section>
        </main>
    );
}
