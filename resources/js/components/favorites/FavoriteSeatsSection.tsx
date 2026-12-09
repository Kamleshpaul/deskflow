import { Link } from '@inertiajs/react';
import { format, parseISO } from 'date-fns';
import { Armchair, Loader2, MapPin, Star } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { FavoriteSeatSummary } from '@/types/favorites';
import FavoriteStatusBadge from './FavoriteStatusBadge';
import { useQuickBook } from './use-quick-book';

interface Props {
    favorites: FavoriteSeatSummary[];
    date: string;
    canBook: boolean;
    hasBooking: boolean;
}

/** The "Your favorite seats" block on the book page, scoped to the selected day. */
export default function FavoriteSeatsSection({ favorites, date, canBook, hasBooking }: Props) {
    const { bookSeat, pendingSeat } = useQuickBook(date);

    if (favorites.length === 0) {
        return null;
    }

    return (
        <Card>
            <CardHeader className="gap-1">
                <CardTitle className="flex items-center gap-2">
                    <Star className="size-4 fill-warning text-warning" aria-hidden /> Your favorite seats
                </CardTitle>
                <CardDescription>
                    {format(parseISO(date), 'EEEE d MMMM')} · star a seat once, then book it in one click on any day.
                </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {favorites.map((favorite) => {
                    const bookable = favorite.status === 'free' && canBook && !hasBooking;
                    const blockedReason = !canBook
                        ? "Bookings aren't open for this day."
                        : hasBooking
                          ? 'You already have a seat booked for this day.'
                          : undefined;

                    return (
                        <div key={favorite.id} className="flex flex-col gap-2 rounded-lg border p-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-sm font-medium">
                                    <Armchair className="size-4 text-muted-foreground" aria-hidden />
                                    {favorite.seatLabel}
                                </span>
                                <FavoriteStatusBadge status={favorite.status} />
                            </div>
                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <MapPin className="size-3.5 shrink-0" aria-hidden />
                                <span className="truncate">
                                    {favorite.locationName} · {favorite.buildingName} · {favorite.floorName}
                                </span>
                            </p>
                            <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                                {favorite.status === 'free' && (
                                    <Button
                                        size="sm"
                                        disabled={!bookable || pendingSeat === favorite.seatId}
                                        title={blockedReason}
                                        onClick={() => bookSeat(favorite.seatId, favorite.seatLabel)}
                                    >
                                        {pendingSeat === favorite.seatId ? (
                                            <>
                                                <Loader2 className="animate-spin" aria-hidden /> Booking…
                                            </>
                                        ) : (
                                            'Book'
                                        )}
                                    </Button>
                                )}
                                <Button asChild size="sm" variant="outline">
                                    <Link href={`/floors/${favorite.floorId}?date=${date}`}>View on map</Link>
                                </Button>
                            </div>
                        </div>
                    );
                })}
            </CardContent>
        </Card>
    );
}
