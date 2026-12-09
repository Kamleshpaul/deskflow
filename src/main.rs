use std::process::ExitCode;

// mimalloc handles a server's many small, short-lived allocations across threads faster than the system allocator...
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn main() -> ExitCode {
    if let Err(error) = app::prepare_runtime() {
        eprintln!("deskflow: {error}");
        return ExitCode::FAILURE;
    }

    app::configure().run()
}
