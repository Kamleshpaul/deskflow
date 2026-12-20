import { router } from '@inertiajs/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

import BuilderToolbar from './BuilderToolbar';
import RoomCanvas from './RoomCanvas';
import Inspector from './Inspector';
import { clamp, normalizeRect, rectsIntersect, snapValue } from './geometry';
import { createSeat, findDuplicateLabels, nextLabel, seatKey, seatSize, useBuilderState } from './useBuilderState';
import type { BuilderTool, Rect, ResizeHandle, Seat } from '../../types/room';

interface SeatBuilderProps {
    initialSeats: Seat[];
    /** Return `false` (or a promise of it) to keep the layout dirty when saving fails. */
    onSave?: (seats: Seat[]) => boolean | void | Promise<boolean | void>;
    planUrl?: string;
    planWidth?: number;
    planHeight?: number;
    className?: string;
}

const MIN_SEAT_SIZE = 3;

interface MoveOrigin {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

type DragState =
    | {
          kind: 'move';
          pointerId: number;
          start: { x: number; y: number };
          origins: MoveOrigin[];
          moved: boolean;
      }
    | { kind: 'resize'; pointerId: number; start: { x: number; y: number }; origin: Seat; handle: ResizeHandle }
    | {
          kind: 'marquee';
          pointerId: number;
          start: { x: number; y: number };
          current: { x: number; y: number };
          additive: boolean;
      };

/** Axis-aligned bounds of a (possibly rotated) seat, in plan percentages. */
function seatBounds(seat: Seat): Rect {
    if (!seat.rotation) return { x: seat.x, y: seat.y, w: seat.w, h: seat.h };
    const angle = (seat.rotation * Math.PI) / 180;
    const cx = seat.x + seat.w / 2;
    const cy = seat.y + seat.h / 2;
    const corners = [
        { x: -seat.w / 2, y: -seat.h / 2 },
        { x: seat.w / 2, y: -seat.h / 2 },
        { x: seat.w / 2, y: seat.h / 2 },
        { x: -seat.w / 2, y: seat.h / 2 },
    ].map((corner) => ({
        x: cx + corner.x * Math.cos(angle) - corner.y * Math.sin(angle),
        y: cy + corner.x * Math.sin(angle) + corner.y * Math.cos(angle),
    }));
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY };
}

/** Resizes a seat from a corner handle. The drag delta is mapped into the seat's rotated space. */
function resizeSeat(origin: Seat, handle: ResizeHandle, dx: number, dy: number, snap: boolean): Rect {
    const angle = (origin.rotation * Math.PI) / 180;
    const localDx = dx * Math.cos(angle) + dy * Math.sin(angle);
    const localDy = -dx * Math.sin(angle) + dy * Math.cos(angle);

    let x = origin.x;
    let y = origin.y;
    let w = origin.w;
    let h = origin.h;

    if (handle.includes('e')) w += localDx;
    if (handle.includes('s')) h += localDy;
    if (handle.includes('w')) {
        x += localDx;
        w -= localDx;
    }
    if (handle.includes('n')) {
        y += localDy;
        h -= localDy;
    }

    if (snap) {
        x = Math.round(x);
        y = Math.round(y);
        w = Math.round(w);
        h = Math.round(h);
    }

    if (w < MIN_SEAT_SIZE) {
        if (handle.includes('w')) x -= MIN_SEAT_SIZE - w;
        w = MIN_SEAT_SIZE;
    }
    if (h < MIN_SEAT_SIZE) {
        if (handle.includes('n')) y -= MIN_SEAT_SIZE - h;
        h = MIN_SEAT_SIZE;
    }

    x = clamp(x, 0, 100 - MIN_SEAT_SIZE);
    y = clamp(y, 0, 100 - MIN_SEAT_SIZE);
    w = clamp(w, MIN_SEAT_SIZE, 100 - x);
    h = clamp(h, MIN_SEAT_SIZE, 100 - y);
    return { x, y, w, h };
}

function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export default function SeatBuilder({
    initialSeats,
    onSave,
    planUrl,
    planWidth,
    planHeight,
    className,
}: SeatBuilderProps) {
    const { state, dispatch, canUndo, canRedo, dirty } = useBuilderState(initialSeats);
    const [tool, setTool] = useState<BuilderTool>('select');
    const [snap, setSnap] = useState(true);
    const [marquee, setMarquee] = useState<Rect | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);
    const dragRef = useRef<DragState | null>(null);

    const selectedIdSet = useMemo(() => new Set(state.selectedIds), [state.selectedIds]);
    const selectedSeats = useMemo(
        () => state.seats.filter((seat) => selectedIdSet.has(seatKey(seat))),
        [state.seats, selectedIdSet],
    );
    const duplicateLabels = useMemo(() => findDuplicateLabels(state.seats), [state.seats]);

    const pointFromEvent = useCallback((event: { clientX: number; clientY: number }) => {
        const svg = svgRef.current;
        if (!svg) return { x: 0, y: 0 };
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return { x: 0, y: 0 };
        return {
            x: clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100),
            y: clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100),
        };
    }, []);

    const handleSeatPointerDown = (seat: Seat, event: ReactPointerEvent<SVGGElement>) => {
        if (event.button !== 0) return;
        // In Pan mode the event must bubble to RoomCanvas so the map pans.
        if (tool === 'pan') return;
        event.stopPropagation();
        const id = seatKey(seat);

        if (tool === 'desk' || tool === 'room') {
            dispatch({ type: 'select', ids: [id] });
            return;
        }

        event.currentTarget.focus({ preventScroll: true });

        if (event.shiftKey) {
            dispatch({ type: 'toggle-select', id });
            return;
        }

        const alreadySelected = selectedIdSet.has(id);
        if (!alreadySelected) dispatch({ type: 'select', ids: [id] });

        const movedIds = alreadySelected ? state.selectedIds : [id];
        const origins: MoveOrigin[] = state.seats
            .filter((candidate) => movedIds.includes(seatKey(candidate)))
            .map((candidate) => ({
                id: seatKey(candidate),
                x: candidate.x,
                y: candidate.y,
                w: candidate.w,
                h: candidate.h,
            }));

        dragRef.current = {
            kind: 'move',
            pointerId: event.pointerId,
            start: pointFromEvent(event),
            origins,
            moved: false,
        };
        dispatch({ type: 'gesture-start' });
        svgRef.current?.setPointerCapture(event.pointerId);
        event.preventDefault();
    };

    const handleHandlePointerDown = (seat: Seat, handle: ResizeHandle, event: ReactPointerEvent<SVGRectElement>) => {
        event.stopPropagation();
        if (event.button !== 0) return;
        dragRef.current = {
            kind: 'resize',
            pointerId: event.pointerId,
            start: pointFromEvent(event),
            origin: seat,
            handle,
        };
        dispatch({ type: 'gesture-start' });
        svgRef.current?.setPointerCapture(event.pointerId);
        event.preventDefault();
    };

    const handleSurfacePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
        if (event.button !== 0) return;
        const point = pointFromEvent(event);

        if (tool === 'desk' || tool === 'room') {
            const kind = tool;
            const size = seatSize(kind);
            const seat = createSeat({
                kind,
                label: nextLabel(state.seats),
                x: clamp(snapValue(point.x - size.w / 2, snap), 0, 100 - size.w),
                y: clamp(snapValue(point.y - size.h / 2, snap), 0, 100 - size.h),
                ...size,
            });
            dispatch({ type: 'add', seats: [seat] });
            return;
        }

        if (tool === 'pan') return;

        if (!event.shiftKey) dispatch({ type: 'select', ids: [] });
        dragRef.current = {
            kind: 'marquee',
            pointerId: event.pointerId,
            start: point,
            current: point,
            additive: event.shiftKey,
        };
        setMarquee({ x: point.x, y: point.y, w: 0, h: 0 });
        svgRef.current?.setPointerCapture(event.pointerId);
    };

    const handleSurfacePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        const point = pointFromEvent(event);

        if (drag.kind === 'move') {
            const dx = point.x - drag.start.x;
            const dy = point.y - drag.start.y;
            if (!drag.moved && Math.hypot(dx, dy) < 0.5) return;
            drag.moved = true;
            dispatch({
                type: 'move',
                transient: true,
                positions: drag.origins.map((origin) => ({
                    id: origin.id,
                    x: clamp(snapValue(origin.x + dx, snap), 0, 100 - origin.w),
                    y: clamp(snapValue(origin.y + dy, snap), 0, 100 - origin.h),
                })),
            });
            return;
        }

        if (drag.kind === 'resize') {
            const dx = point.x - drag.start.x;
            const dy = point.y - drag.start.y;
            dispatch({
                type: 'resize',
                id: seatKey(drag.origin),
                rect: resizeSeat(drag.origin, drag.handle, dx, dy, snap),
                transient: true,
            });
            return;
        }

        drag.current = point;
        setMarquee(normalizeRect(drag.start, point));
    };

    const finishPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;

        if (drag.kind === 'marquee') {
            const rect = normalizeRect(drag.start, drag.current);
            if (rect.w >= 0.5 || rect.h >= 0.5) {
                const ids = state.seats.filter((seat) => rectsIntersect(seatBounds(seat), rect)).map(seatKey);
                dispatch({ type: 'marquee-select', ids, additive: drag.additive });
            }
            setMarquee(null);
        } else {
            dispatch({ type: 'gesture-end' });
        }

        dragRef.current = null;
        const svg = svgRef.current;
        if (svg?.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    };

    const cancelPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (drag.kind !== 'marquee') dispatch({ type: 'gesture-end' });
        dragRef.current = null;
        setMarquee(null);
    };

    const handleSeatKeyDown = (seat: Seat, event: ReactKeyboardEvent<SVGGElement>) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) dispatch({ type: 'toggle-select', id: seatKey(seat) });
        else dispatch({ type: 'select', ids: [seatKey(seat)] });
    };

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (isTypingTarget(event.target)) return;
            const modifier = event.metaKey || event.ctrlKey;

            if (modifier && event.key.toLowerCase() === 'z') {
                event.preventDefault();
                dispatch({ type: event.shiftKey ? 'redo' : 'undo' });
                return;
            }
            if (modifier && event.key.toLowerCase() === 'd') {
                event.preventDefault();
                dispatch({ type: 'duplicate' });
                return;
            }
            if (modifier) return;

            switch (event.key) {
                case 'Delete':
                case 'Backspace':
                    event.preventDefault();
                    dispatch({ type: 'delete' });
                    break;
                case 'r':
                case 'R':
                    event.preventDefault();
                    dispatch({ type: 'rotate' });
                    break;
                case 'v':
                case 'V':
                    setTool('select');
                    break;
                case 'd':
                case 'D':
                    setTool('desk');
                    break;
                case 'o':
                case 'O':
                    setTool('room');
                    break;
                case 'h':
                case 'H':
                    setTool('pan');
                    break;
                case 'Escape':
                    dispatch({ type: 'select', ids: [] });
                    setTool('select');
                    break;
                case 'ArrowLeft':
                case 'ArrowRight':
                case 'ArrowUp':
                case 'ArrowDown': {
                    event.preventDefault();
                    const step = event.shiftKey ? 5 : 1;
                    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
                    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
                    dispatch({ type: 'nudge', dx, dy });
                    break;
                }
                default:
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [dispatch]);

    useEffect(() => {
        if (!dirty) return;
        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        // Links inside the app don't unload the page, so ask before an Inertia visit too. Saving
        // is a PUT and the upload a POST, so only plain page visits (GET) are guarded.
        const removeVisitGuard = router.on('before', (event) => {
            if (event.detail.visit.method !== 'get') {
                return;
            }
            if (!window.confirm('You have unsaved seat changes. Leave without saving?')) {
                event.preventDefault();
            }
        });
        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            removeVisitGuard();
        };
    }, [dirty]);

    const handleSave = async () => {
        const result = await onSave?.(state.seats);

        if (result !== false) {
            dispatch({ type: 'saved' });
        }
    };

    const cursor = tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair';

    return (
        <div className={`flex flex-col gap-3 ${className ?? ''}`}>
            <BuilderToolbar
                tool={tool}
                onToolChange={setTool}
                snap={snap}
                onSnapChange={setSnap}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={() => dispatch({ type: 'undo' })}
                onRedo={() => dispatch({ type: 'redo' })}
                dirty={dirty}
                onSave={handleSave}
                onAddRow={(count, spacing) => dispatch({ type: 'add-row', count, spacing, kind: 'desk' })}
                selectionCount={selectedSeats.length}
                onDelete={() => dispatch({ type: 'delete' })}
                onDuplicate={() => dispatch({ type: 'duplicate' })}
                onRotate={() => dispatch({ type: 'rotate' })}
            />

            <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                    {state.seats.length === 0 && (
                        <p className="rounded-lg border border-dashed bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
                            <span className="font-medium text-foreground">No seats yet.</span> Pick{' '}
                            <span className="font-medium text-foreground">Add desk</span> or{' '}
                            <span className="font-medium text-foreground">Add meeting room</span> in the toolbar and
                            click the plan to place one, or use{' '}
                            <span className="font-medium text-foreground">Add row</span> to drop a row of desks at once.
                            Save when you're done.
                        </p>
                    )}
                    <RoomCanvas
                        seats={state.seats}
                        mode="edit"
                        selectedIds={selectedIdSet}
                        planUrl={planUrl}
                        planWidth={planWidth}
                        planHeight={planHeight}
                        svgRef={svgRef}
                        cursor={cursor}
                        marquee={marquee}
                        showHandles={tool === 'select' && selectedSeats.length === 1}
                        fitHeight
                        panTool={tool === 'pan'}
                        surfaceHandlers={{
                            onPointerDown: handleSurfacePointerDown,
                            onPointerMove: handleSurfacePointerMove,
                            onPointerUp: finishPointer,
                            onPointerCancel: cancelPointer,
                        }}
                        onSeatPointerDown={handleSeatPointerDown}
                        onSeatKeyDown={handleSeatKeyDown}
                        onHandlePointerDown={handleHandlePointerDown}
                    />
                    <p className="text-xs text-muted-foreground">
                        Drag to move · Shift-click to multi-select · R rotates · Arrows nudge · Cmd/Ctrl+D duplicates ·
                        Cmd/Ctrl+Z undoes
                    </p>
                </div>

                <Inspector
                    seats={state.seats}
                    selectedSeats={selectedSeats}
                    duplicateLabels={duplicateLabels}
                    onUpdate={(id, patch) => dispatch({ type: 'update', id, patch })}
                    onDelete={() => dispatch({ type: 'delete' })}
                    onDuplicate={() => dispatch({ type: 'duplicate' })}
                    onRotate={() => dispatch({ type: 'rotate' })}
                    className="lg:w-80 lg:shrink-0"
                />
            </div>
        </div>
    );
}
