use std::collections::BTreeMap;

use app::models::{Company, Membership, Role, THEME_TOKENS, User};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::{Value, json};

mod support;

fn theme() -> Value {
    let colors = |value: &str| -> BTreeMap<&str, String> {
        THEME_TOKENS.iter().map(|token| (*token, value.to_owned())).collect()
    };

    json!({
        "name": "Acme",
        "radius": 0.5,
        "light": colors("oklch(0.6231 0.1880 259.8145)"),
        "dark": colors("#0f172a"),
    })
}

#[laravel::test]
async fn a_theme_applies_to_its_own_company_only(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let outsider = User::factory().create().await?;
    let other = Company::factory().create().await?;
    create!(Membership {
        company: &other,
        user: &outsider,
        role: Role::Admin,
    })
    .await?;

    app.put("/admin/theme")
        .acting_as(&demo.admin)
        .json(theme())
        .await
        .assert_valid(&["name", "radius", "light", "dark"])
        .assert_redirect();

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("currentCompany.theme.name", "Acme")
        .equals("currentCompany.theme.radius", 0.5)
        .equals("currentCompany.theme.light.primary", "oklch(0.6231 0.1880 259.8145)")
        .equals("currentCompany.theme.dark.sidebar", "#0f172a");

    app.get("/admin/theme")
        .acting_as(&outsider)
        .await
        .assert_ok()
        .assert_inertia()
        .component("Admin/Theme")
        .equals("currentCompany.theme", Value::Null);

    Ok(())
}

#[laravel::test]
async fn admins_can_go_back_to_the_default_theme(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.put("/admin/theme").acting_as(&demo.admin).json(theme()).await;
    assert!(Company::find_or_fail(demo.company.id).await?.theme.is_some());

    app.delete("/admin/theme")
        .acting_as(&demo.admin)
        .await
        .assert_redirect();
    assert!(Company::find_or_fail(demo.company.id).await?.theme.is_none());

    Ok(())
}

#[laravel::test]
async fn themes_only_accept_plain_colors(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    for value in [
        "url(https://evil.test/x)",
        "red;} body{display:none",
        "#fff}</style><script>",
        "var(--primary)",
        "#12345",
        "",
    ] {
        let mut theme = theme();
        theme["light"]["primary"] = json!(value);

        app.put("/admin/theme")
            .acting_as(&demo.admin)
            .json(theme)
            .await
            .assert_invalid(&["light.primary"]);
    }

    let mut unknown = theme();
    unknown["dark"]["x}body{--y"] = json!("#ffffff");
    let mut missing = theme();
    missing["dark"].as_object_mut().expect("colours").remove("ring");

    for theme in [unknown, missing] {
        app.put("/admin/theme")
            .acting_as(&demo.admin)
            .json(theme)
            .await
            .assert_invalid(&["dark"]);
    }

    assert!(Company::find_or_fail(demo.company.id).await?.theme.is_none());

    Ok(())
}

#[laravel::test]
async fn members_cannot_change_the_theme(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;

    app.get("/admin/theme").acting_as(&demo.member).await.assert_forbidden();
    app.put("/admin/theme")
        .acting_as(&demo.member)
        .json(theme())
        .await
        .assert_forbidden();
    app.delete("/admin/theme")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    Ok(())
}
