use app::models::Company;
use laravel::http::client::Attachment;
use laravel::storage;
use laravel::testing::prelude::*;

mod support;

#[laravel::test]
async fn admins_can_upload_replace_and_remove_the_logo(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let disk = storage::fake("public")?;

    app.post("/admin/logo")
        .acting_as(&demo.admin)
        .attach("logo", Attachment::fake_image("logo.png", 200, 200))
        .await
        .assert_redirect();

    let first = logo_path(demo.company.id).await?.expect("logo path saved");
    disk.assert_exists(&first).await;

    app.get("/dashboard")
        .acting_as(&demo.member)
        .await
        .assert_ok()
        .assert_inertia()
        .equals("currentCompany.logoUrl", storage::disk("public")?.url(&first).await?);

    app.post("/admin/logo")
        .acting_as(&demo.admin)
        .attach("logo", Attachment::fake_image("new.png", 300, 300))
        .await
        .assert_redirect();

    let second = logo_path(demo.company.id).await?.expect("logo path saved");
    disk.assert_missing(&first).await;
    disk.assert_exists(&second).await;

    app.delete("/admin/logo").acting_as(&demo.admin).await.assert_redirect();

    assert_eq!(logo_path(demo.company.id).await?, None);
    disk.assert_missing(&second).await;

    Ok(())
}

#[laravel::test]
async fn logo_uploads_must_be_small_images(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let _disk = storage::fake("public")?;

    // A real PNG padded past the limit, so only its size is wrong.
    let mut large = include_bytes!("../database/seeders/room_plans/l-shape.png").to_vec();
    large.resize(3 * 1024 * 1024, 0);

    for (attachment, message) in [
        (Attachment::fake("logo.svg", 4), "image"),
        (Attachment::from_data(large, "logo.png"), "2048 kilobytes"),
    ] {
        app.post("/admin/logo")
            .acting_as(&demo.admin)
            .attach("logo", attachment)
            .await
            .assert_redirect()
            .assert_invalid_messages(&[("logo", message)]);
    }

    assert_eq!(logo_path(demo.company.id).await?, None);

    Ok(())
}

#[laravel::test]
async fn members_cannot_change_the_logo(app: Application) -> laravel::Result<()> {
    let demo = support::demo().await?;
    let _disk = storage::fake("public")?;

    app.post("/admin/logo")
        .acting_as(&demo.member)
        .attach("logo", Attachment::fake_image("logo.png", 200, 200))
        .await
        .assert_forbidden();
    app.delete("/admin/logo")
        .acting_as(&demo.member)
        .await
        .assert_forbidden();

    assert_eq!(logo_path(demo.company.id).await?, None);

    Ok(())
}

async fn logo_path(company_id: u64) -> laravel::Result<Option<String>> {
    Ok(Company::find_or_fail(company_id).await?.logo_path)
}
