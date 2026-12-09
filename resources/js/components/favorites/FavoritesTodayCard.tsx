import { Link } from '@inertiajs/react';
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

/** A compact dashboard card: today's availability for the seats you starred. */
export default function FavoritesTodayCard({ favorites, date, canBook, hasBooking }: Props) {
    const { bookSeat, pendingSeat } = useQuickBook(date);

    return (
        <Card>
            <CardHeader className="gap-1">
                <CardTitle className="flex items-center gap-2">
                    <Star className="size-4 fill-warning text-warning" aria-hidden /> Favorites today
                </CardTitle>
                <CardDescription>Your starred seats and whether they are free right now.</CardDescription>
            </CardHeader>
            <CardContent>
                {favorites.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 py-8 text-center">
                        <span className="flex size-11 items-center justify-center rounded-full bg-muted">
                            <Star className="size-5 text-muted-foreground" aria-hidden />
                        </span>
                        <div className="flex flex-col gap-1">
                            <p className="text-sm font-medium">No favorite seats yet</p>
                            <p className="max-w-sm text-sm text-muted-foreground">
                                Star a seat on any floor map and it shows up here with today&apos;s availability.
                            </p>
                        </div>
                        <Button asChild size="sm" variant="outline">
                            <Link href="/book">Find a floor</Link>
                        </Button>
                    </div>
                ) : (
                    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {favorites.map((favorite) => {
                            const bookable = favorite.status === 'free' && canBook && !hasBooking;

                            return (
                                <li
                                    key={favorite.id}
                                    className="flex flex-col gap-2 rounded-lg border p-3 transition-colors hover:bg-muted/40"
                                >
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
                                            {favorite.buildingName} · {favorite.floorName}
                                        </span>
                                    </p>
                                    <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                                        {favorite.status === 'free' && (
                                            <Button
                                                size="sm"
                                                disabled={!bookable || pendingSeat === favorite.seatId}
                                                title={
                                                    !canBook
                                                        ? "Bookings aren't open for today."
                                                        : hasBooking
                                                          ? 'You already have a seat booked for today.'
                                                          : undefined
                                                }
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
                                        <Button asChild size="sm" variant="ghost">
                                            <Link href={`/floors/${favorite.floorId}?date=${date}`}>View on map</Link>
                                        </Button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}
