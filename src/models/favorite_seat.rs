use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Seat, User};

#[model]
pub struct FavoriteSeat {
    pub id: u64,
    pub user_id: u64,
    pub seat_id: u64,
    pub created_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[belongs_to]
    pub seat: BelongsTo<Seat>,
}

impl FavoriteSeat {
    /// How many seats one person may star at once.
    pub const LIMIT: u64 = 20;

    /// The user's starred seat ids, oldest first, so lists keep a stable order.
    pub async fn ids_for_user(user_id: u64) -> laravel::Result<Vec<u64>> {
        FavoriteSeat::query()
            .filter(FavoriteSeat::user_id.eq(user_id))
            .order_by(FavoriteSeat::created_at)
            .order_by(FavoriteSeat::id)
            .pluck(FavoriteSeat::seat_id)
            .await
    }

    pub async fn is_favorite(user_id: u64, seat_id: u64) -> laravel::Result<bool> {
        FavoriteSeat::query()
            .filter(FavoriteSeat::user_id.eq(user_id) & FavoriteSeat::seat_id.eq(seat_id))
            .exists()
            .await
    }

    pub async fn count_for_user(user_id: u64) -> laravel::Result<u64> {
        FavoriteSeat::query()
            .filter(FavoriteSeat::user_id.eq(user_id))
            .count()
            .await
    }
}

#[factory(FavoriteSeat)]
pub struct FavoriteSeatFactory;

impl FavoriteSeatFactory {
    fn definition(_fake: &mut Faker) -> impl IntoCreate<FavoriteSeat> {
        create!(FavoriteSeat {
            user: User::factory(),
            seat: Seat::factory(),
        })
    }
}
