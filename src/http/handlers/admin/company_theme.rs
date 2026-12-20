use std::collections::BTreeMap;

use laravel::inertia::{self, Page, props};
use laravel::model::update;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::http::middleware::CurrentCompany;
use crate::models::{THEME_TOKENS, Theme};

// Plain colours only, since the values end up in a stylesheet every member loads.
#[laravel::input]
#[validate(authenticated)]
pub struct UpdateTheme {
    #[validate(required, max_length(60))]
    pub name: String,
    #[validate(required, min_value(0), max_value(2))]
    pub radius: f64,
    #[validate(
        required,
        each(
            required,
            regex(r"\A(?i:#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(oklch|oklab|hsla?|rgba?|lab|lch)\([0-9a-z.%,/ +-]{1,60}\))\z")
                .message("Enter a colour like #2563eb or oklch(0.6 0.19 260)."),
        )
    )]
    pub light: BTreeMap<String, String>,
    #[validate(
        required,
        each(
            required,
            regex(r"\A(?i:#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(oklch|oklab|hsla?|rgba?|lab|lch)\([0-9a-z.%,/ +-]{1,60}\))\z")
                .message("Enter a colour like #2563eb or oklch(0.6 0.19 260)."),
        )
    )]
    pub dark: BTreeMap<String, String>,
}

/// The theme itself is a shared prop, since every page needs it.
pub async fn edit(_current: CurrentCompany) -> laravel::Result<Page> {
    Ok(inertia::render("Admin/Theme", props! {}))
}

pub async fn update(current: CurrentCompany, Valid(form): Valid<UpdateTheme>) -> laravel::Result<Redirect> {
    if !has_every_color(&form.light) {
        invalid!(light => "The light colours don't match the ones a theme sets.");
    }
    if !has_every_color(&form.dark) {
        invalid!(dark => "The dark colours don't match the ones a theme sets.");
    }

    let mut company = current.company;
    update!(company {
        theme: Some(Theme {
            name: form.name,
            radius: form.radius,
            light: form.light,
            dark: form.dark,
        }),
    })
    .await?;

    inertia::flash("success", "Theme saved for your company.")?;

    Ok(Redirect::back())
}

pub async fn destroy(current: CurrentCompany) -> laravel::Result<Redirect> {
    let mut company = current.company;
    update!(company { theme: None }).await?;

    inertia::flash("success", "Your company is back on the DeskFlow theme.")?;

    Ok(Redirect::back())
}

fn has_every_color(colors: &BTreeMap<String, String>) -> bool {
    colors.len() == THEME_TOKENS.len() && THEME_TOKENS.iter().all(|token| colors.contains_key(*token))
}
