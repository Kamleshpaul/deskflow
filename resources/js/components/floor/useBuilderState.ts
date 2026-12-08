import { useReducer } from 'react';

import { clamp } from './geometry';
import type { Rect, Seat, SeatKind } from '../../types/floor';

const HISTORY_LIMIT = 100;

let fallbackId = 0;

export function createSeatId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `local-${crypto.randomUUID()}`;
    }
    fallbackId += 1;
    return `local-${fallbackId}`;
}

export function seatKey(seat: Seat): string {
    return String(seat.id);
}

export function seatSize(kind: SeatKind): { w: number; h: number } {
    switch (kind) {
        case 'room':
            return { w: 22, h: 14 };
        case 'standing':
            return { w: 8, h: 5 };
        default:
            return { w: 10, h: 6 };
    }
}

export type SeatDraft = Partial<Seat> & { x: number; y: number };

export function createSeat(draft: SeatDraft): Seat {
    const size = seatSize(draft.kind ?? 'desk');
    return {
        id: createSeatId(),
        label: '',
        kind: 'desk',
        w: size.w,
        h: size.h,
        rotation: 0,
        amenities: [],
        is_active: true,
        ...draft,
    };
}

/** Next auto label in the A-01, A-02, … sequence. */
export function nextLabel(seats: Seat[], prefix = 'A'): string {
    let max = 0;
    for (const seat of seats) {
        const label = seat.label.trim().toUpperCase();
        if (!label.startsWith(`${prefix}-`)) continue;
        const value = Number.parseInt(label.slice(prefix.length + 1), 10);
        if (Number.isFinite(value)) max = Math.max(max, value);
    }
    return `${prefix}-${String(max + 1).padStart(2, '0')}`;
}

/** Labels that appear on more than one seat (compared case-insensitively). */
export function findDuplicateLabels(seats: Seat[]): string[] {
    const groups = new Map<string, string[]>();
    for (const seat of seats) {
        const label = seat.label.trim();
        if (!label) continue;
        const key = label.toLowerCase();
        groups.set(key, [...(groups.get(key) ?? []), label]);
    }
    return [...groups.values()].filter((group) => group.length > 1).map((group) => group[0]);
}

export interface BuilderState {
    seats: Seat[];
    selectedIds: string[];
    /** Seats as of the last load/save, used to compute the dirty flag. */
    baseline: Seat[];
    past: Seat[][];
    future: Seat[][];
    /** Snapshot kept while a pointer gesture is in progress. */
    pending: Seat[] | null;
    /** Marker of the last field edited, so typing in an input is one undo step. */
    lastEdit: string | null;
    dirty: boolean;
}

export type BuilderAction =
    | { type: 'gesture-start' }
    | { type: 'gesture-end' }
    | { type: 'add'; seats: Seat[]; select?: boolean }
    | { type: 'move'; positions: Array<{ id: string; x: number; y: number }>; transient?: boolean }
    | { type: 'resize'; id: string; rect: Rect; transient?: boolean }
    | { type: 'rotate' }
    | { type: 'delete' }
    | { type: 'duplicate' }
    | { type: 'update'; id: string; patch: Partial<Omit<Seat, 'id'>> }
    | { type: 'select'; ids: string[] }
    | { type: 'toggle-select'; id: string }
    | { type: 'marquee-select'; ids: string[]; additive?: boolean }
    | { type: 'nudge'; dx: number; dy: number }
    | { type: 'add-row'; count: number; spacing: number; kind: SeatKind }
    | { type: 'load'; seats: Seat[] }
    | { type: 'reset' }
    | { type: 'undo' }
    | { type: 'redo' }
    | { type: 'saved' };

export function createInitialState(seats: Seat[]): BuilderState {
    return {
        seats,
        selectedIds: [],
        baseline: seats,
        past: [],
        future: [],
        pending: null,
        lastEdit: null,
        dirty: false,
    };
}

function seatsEqual(a: Seat[], b: Seat[]): boolean {
    if (a.length !== b.length) return false;
    return a.every((seat, index) => {
        const other = b[index];
        return (
            seat.id === other.id &&
            seat.label === other.label &&
            seat.kind === other.kind &&
            seat.x === other.x &&
            seat.y === other.y &&
            seat.w === other.w &&
            seat.h === other.h &&
            seat.rotation === other.rotation &&
            seat.is_active === other.is_active &&
            [...seat.amenities].sort().join('|') === [...other.amenities].sort().join('|')
        );
    });
}

function pushHistory(state: BuilderState, seats: Seat[]): BuilderState {
    return {
        ...state,
        seats,
        past: [...state.past, state.seats].slice(-HISTORY_LIMIT),
        future: [],
    };
}

function editMarker(action: Extract<BuilderAction, { type: 'update' }>): string {
    return `${action.id}:${Object.keys(action.patch).sort().join(',')}`;
}

function reduce(state: BuilderState, action: BuilderAction): BuilderState {
    switch (action.type) {
        case 'gesture-start':
            return { ...state, pending: state.seats };

        case 'gesture-end': {
            const pending = state.pending;
            if (!pending) return state;
            if (seatsEqual(pending, state.seats)) return { ...state, pending: null };
            return {
                ...state,
                past: [...state.past, pending].slice(-HISTORY_LIMIT),
                future: [],
                pending: null,
            };
        }

        case 'add': {
            const seats = [...state.seats, ...action.seats];
            const next = pushHistory(state, seats);
            return action.select === false ? next : { ...next, selectedIds: action.seats.map(seatKey) };
        }

        case 'move': {
            const positions = new Map(action.positions.map((position) => [position.id, position]));
            const seats = state.seats.map((seat) => {
                const position = positions.get(seatKey(seat));
                return position ? { ...seat, x: position.x, y: position.y } : seat;
            });
            return action.transient ? { ...state, seats } : pushHistory(state, seats);
        }

        case 'resize': {
            const seats = state.seats.map((seat) => (seatKey(seat) === action.id ? { ...seat, ...action.rect } : seat));
            return action.transient ? { ...state, seats } : pushHistory(state, seats);
        }

        case 'rotate': {
            if (state.selectedIds.length === 0) return state;
            const seats = state.seats.map((seat) =>
                state.selectedIds.includes(seatKey(seat)) ? { ...seat, rotation: (seat.rotation + 90) % 360 } : seat,
            );
            return pushHistory(state, seats);
        }

        case 'delete': {
            if (state.selectedIds.length === 0) return state;
            const seats = state.seats.filter((seat) => !state.selectedIds.includes(seatKey(seat)));
            return { ...pushHistory(state, seats), selectedIds: [] };
        }

        case 'duplicate': {
            const selected = state.seats.filter((seat) => state.selectedIds.includes(seatKey(seat)));
            if (selected.length === 0) return state;
            const copies: Seat[] = [];
            for (const seat of selected) {
                copies.push({
                    ...seat,
                    id: createSeatId(),
                    label: nextLabel([...state.seats, ...copies]),
                    x: clamp(seat.x + 2, 0, 100 - seat.w),
                    y: clamp(seat.y + 2, 0, 100 - seat.h),
                    amenities: [...seat.amenities],
                });
            }
            return {
                ...pushHistory(state, [...state.seats, ...copies]),
                selectedIds: copies.map(seatKey),
            };
        }

        case 'update': {
            const seats = state.seats.map((seat) =>
                seatKey(seat) === action.id ? { ...seat, ...action.patch } : seat,
            );
            if (state.lastEdit === editMarker(action)) return { ...state, seats };
            return pushHistory(state, seats);
        }

        case 'select':
            return { ...state, selectedIds: action.ids };

        case 'toggle-select':
            return {
                ...state,
                selectedIds: state.selectedIds.includes(action.id)
                    ? state.selectedIds.filter((id) => id !== action.id)
                    : [...state.selectedIds, action.id],
            };

        case 'marquee-select': {
            const ids = action.additive ? [...new Set([...state.selectedIds, ...action.ids])] : action.ids;
            return { ...state, selectedIds: ids };
        }

        case 'nudge': {
            if (state.selectedIds.length === 0) return state;
            const seats = state.seats.map((seat) =>
                state.selectedIds.includes(seatKey(seat))
                    ? {
                          ...seat,
                          x: clamp(seat.x + action.dx, 0, 100 - seat.w),
                          y: clamp(seat.y + action.dy, 0, 100 - seat.h),
                      }
                    : seat,
            );
            return pushHistory(state, seats);
        }

        case 'add-row': {
            const count = clamp(Math.round(action.count), 1, 50);
            const spacing = clamp(action.spacing, 1, 100);
            const size = seatSize(action.kind);
            const created: Seat[] = [];
            let x = 6;
            let y = 6;
            for (let index = 0; index < count; index += 1) {
                if (x + size.w > 94) {
                    x = 6;
                    y += size.h + 4;
                }
                created.push(
                    createSeat({
                        label: nextLabel([...state.seats, ...created]),
                        kind: action.kind,
                        x,
                        y: clamp(y, 0, 100 - size.h),
                        ...size,
                    }),
                );
                x += spacing;
            }
            return {
                ...pushHistory(state, [...state.seats, ...created]),
                selectedIds: created.map(seatKey),
            };
        }

        case 'load':
            return createInitialState(action.seats);

        case 'reset': {
            if (seatsEqual(state.seats, state.baseline)) return state;
            return { ...pushHistory(state, state.baseline), selectedIds: [] };
        }

        case 'undo': {
            const previous = state.past[state.past.length - 1];
            if (!previous) return state;
            return {
                ...state,
                seats: previous,
                past: state.past.slice(0, -1),
                future: [state.seats, ...state.future].slice(0, HISTORY_LIMIT),
                selectedIds: state.selectedIds.filter((id) => previous.some((seat) => seatKey(seat) === id)),
                pending: null,
            };
        }

        case 'redo': {
            const next = state.future[0];
            if (!next) return state;
            return {
                ...state,
                seats: next,
                past: [...state.past, state.seats].slice(-HISTORY_LIMIT),
                future: state.future.slice(1),
                selectedIds: state.selectedIds.filter((id) => next.some((seat) => seatKey(seat) === id)),
                pending: null,
            };
        }

        case 'saved':
            return { ...state, baseline: state.seats, dirty: false };

        default:
            return state;
    }
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
    const next = reduce(state, action);
    if (next === state) return state;
    return {
        ...next,
        lastEdit: action.type === 'update' ? editMarker(action) : null,
        dirty: !seatsEqual(next.seats, next.baseline),
    };
}

export function useBuilderState(initialSeats: Seat[]) {
    const [state, dispatch] = useReducer(builderReducer, initialSeats, createInitialState);
    return {
        state,
        dispatch,
        canUndo: state.past.length > 0,
        canRedo: state.future.length > 0,
        dirty: state.dirty,
    };
}
