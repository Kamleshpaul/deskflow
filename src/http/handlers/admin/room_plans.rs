use laravel::http::UploadedFile;
use laravel::inertia;
use laravel::model::update;
use laravel::prelude::*;
use laravel::storage;

use crate::http::handlers::admin::scope;
use crate::http::middleware::CurrentCompany;
use crate::models::Room;

#[laravel::input]
#[validate(authenticated)]
pub struct UpdateRoomPlan {
    #[validate(required, image, mimes("png", "jpg", "jpeg", "webp"), max_kilobytes(5120))]
    pub plan: UploadedFile,
    #[validate(required, min_value(100), max_value(10000))]
    pub plan_width: f64,
    #[validate(required, min_value(100), max_value(10000))]
    pub plan_height: f64,
}

pub async fn update(
    current: CurrentCompany,
    mut room: Room,
    Valid(form): Valid<UpdateRoomPlan>,
) -> laravel::Result<Redirect> {
    scope::ensure_room_company(&current, &room).await?;

    let path = form.plan.store("room-plans").disk("public").await?;
    let previous = room.plan_path.clone();

    update!(room {
        plan_path: &path,
        plan_width: form.plan_width,
        plan_height: form.plan_height,
    })
    .await?;

    if let Some(previous) = previous {
        storage::disk("public")?.delete(&previous).await?;
    }

    inertia::flash("success", "Room plan uploaded.")?;

    Ok(Redirect::back())
}
