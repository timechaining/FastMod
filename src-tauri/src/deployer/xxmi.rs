use super::{deploy_dir_junction_or_copy, remove_junction_safely};
use crate::error::AppResult;
use std::path::Path;

pub fn deploy(
    target_dir: &Path,
    mod_id: &str,
    mod_name: &str,
    mod_files_dir: &Path,
) -> AppResult<String> {
    deploy_dir_junction_or_copy(target_dir, mod_id, mod_name, mod_files_dir)
}

pub fn undeploy(target_dir: &Path, deployed_name: &str) -> AppResult<()> {
    let link_path = target_dir.join(deployed_name);
    remove_junction_safely(&link_path)
}
