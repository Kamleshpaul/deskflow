use laravel::auth::Authenticated;
use laravel::broadcast::Channels;
use laravel::routing::Params;

use crate::models::{Membership, User};

pub fn routes(channel: &mut Channels) {
    // Echo always authorizes against Reverb, even when broadcasts are logged locally.
    channel.via("reverb");
    channel.private("company.{company_id}", authorize_company_member);
}

/// Only members of a company may listen on its private channel.
async fn authorize_company_member(Params(company_id): Params<u64>, user: Authenticated<User>) -> laravel::Result<bool> {
    Ok(Membership::find_for(user.id, company_id).await?.is_some())
}
