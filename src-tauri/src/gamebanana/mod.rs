use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;

const GB_API_BASE: &str = "https://gamebanana.com/apiv11";

#[derive(Debug, Clone)]
pub struct SyncedGbCategory {
    pub gb_category_id: i64,
    pub name: String,
    pub exclusive: bool,
    pub icon_url: Option<String>,
    pub group_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GbModSummary {
    pub id: i64,
    pub name: String,
    pub author: String,
    pub likes: i64,
    pub views: i64,
    pub date_added: i64,
    pub date_modified: i64,
    pub profile_url: String,
    pub thumbnail_url: Option<String>,
    pub cover_url: Option<String>,
    pub category_name: Option<String>,
    pub has_nsfw: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GbModListResponse {
    pub records: Vec<GbModSummary>,
    pub total_count: i64,
    pub is_complete: bool,
    pub page: u32,
    pub per_page: u32,
    pub total_pages: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GbFileOption {
    pub id: i64,
    pub filename: String,
    pub filesize: u64,
    pub download_url: String,
    pub version: String,
    pub description: String,
    pub download_count: i64,
    pub date_added: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GbModDetail {
    pub id: i64,
    pub name: String,
    pub author: String,
    pub version: String,
    pub description_text: String,
    pub profile_url: String,
    pub date_added: i64,
    pub date_modified: i64,
    pub has_nsfw: bool,
    pub category_id: Option<i64>,
    pub category_name: Option<String>,
    pub category_icon_url: Option<String>,
    pub category_is_character: bool,
    pub images: Vec<String>,
    pub files: Vec<GbFileOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgressPayload {
    pub task_id: String,
    pub game_id: String,
    pub gb_mod_id: i64,
    pub mod_name: String,
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f64,
    #[serde(default)]
    pub speed_bytes_per_sec: u64,
    pub message: String,
}

#[derive(Debug, Default)]
pub struct DownloadControl {
    pub paused: AtomicBool,
    pub cancelled: AtomicBool,
}

impl DownloadControl {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Relaxed)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DownloadOutcome {
    Completed,
    Cancelled,
}

#[derive(Debug, Deserialize)]
struct GbCategoryDto {
    #[serde(rename = "_idRow")]
    id_row: i64,
    #[serde(rename = "_sName")]
    name: String,
    #[serde(rename = "_sIconUrl")]
    icon_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GbGameMatchRecord {
    #[serde(rename = "_idRow")]
    id_row: i64,
}

#[derive(Debug, Deserialize)]
struct GbGameMatchResponse {
    #[serde(rename = "_aRecords", default)]
    records: Vec<GbGameMatchRecord>,
}

#[derive(Debug, Default, Deserialize)]
struct GbMetadataDto {
    #[serde(rename = "_nRecordCount", default)]
    record_count: i64,
    #[serde(rename = "_bIsComplete", default)]
    is_complete: bool,
}

#[derive(Debug, Default, Deserialize)]
struct GbSubmitterDto {
    #[serde(rename = "_sName", default)]
    name: String,
}

#[derive(Debug, Default, Deserialize)]
struct GbImageDto {
    #[serde(rename = "_sBaseUrl", default)]
    base_url: String,
    #[serde(rename = "_sFile", default)]
    file: String,
    #[serde(rename = "_sFile530")]
    file_530: Option<String>,
    #[serde(rename = "_sFile220")]
    file_220: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct GbPreviewMediaDto {
    #[serde(rename = "_aImages", default)]
    images: Vec<GbImageDto>,
}

#[derive(Debug, Default, Deserialize)]
struct GbRootCategoryDto {
    #[serde(rename = "_sName", default)]
    name: String,
}

#[derive(Debug, Default, Deserialize)]
struct GbModRecordDto {
    #[serde(rename = "_idRow")]
    id_row: i64,
    #[serde(rename = "_sName", default)]
    name: String,
    #[serde(rename = "_sProfileUrl", default)]
    profile_url: String,
    #[serde(rename = "_tsDateAdded", default)]
    date_added: i64,
    #[serde(rename = "_tsDateModified", default)]
    date_modified: i64,
    #[serde(rename = "_nLikeCount", default)]
    like_count: i64,
    #[serde(rename = "_nViewCount", default)]
    view_count: i64,
    #[serde(rename = "_bHasContentRatings", default)]
    has_content_ratings: bool,
    #[serde(rename = "_aSubmitter")]
    submitter: Option<GbSubmitterDto>,
    #[serde(rename = "_aRootCategory")]
    root_category: Option<GbRootCategoryDto>,
    #[serde(rename = "_aPreviewMedia")]
    preview_media: Option<GbPreviewMediaDto>,
}

#[derive(Debug, Default, Deserialize)]
struct GbModListDto {
    #[serde(rename = "_aMetadata", default)]
    metadata: GbMetadataDto,
    #[serde(rename = "_aRecords", default)]
    records: Vec<GbModRecordDto>,
}

#[derive(Debug, Default, Deserialize)]
struct GbProfileCategoryDto {
    #[serde(rename = "_idRow")]
    id_row: Option<i64>,
    #[serde(rename = "_sName", default)]
    name: String,
    #[serde(rename = "_sIconUrl")]
    icon_url: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct GbFileDto {
    #[serde(rename = "_idRow")]
    id_row: i64,
    #[serde(rename = "_sFile", default)]
    file: String,
    #[serde(rename = "_nFilesize", default)]
    filesize: u64,
    #[serde(rename = "_sDownloadUrl", default)]
    download_url: String,
    #[serde(rename = "_sVersion", default)]
    version: Option<String>,
    #[serde(rename = "_sDescription", default)]
    description: Option<String>,
    #[serde(rename = "_nDownloadCount", default)]
    download_count: i64,
    #[serde(rename = "_tsDateAdded", default)]
    date_added: i64,
    #[serde(rename = "_bIsArchived", default)]
    is_archived: bool,
}

#[derive(Debug, Default, Deserialize)]
struct GbProfilePageDto {
    #[serde(rename = "_idRow")]
    id_row: i64,
    #[serde(rename = "_sName", default)]
    name: String,
    #[serde(rename = "_sVersion")]
    version: Option<String>,
    #[serde(rename = "_sText")]
    text: Option<String>,
    #[serde(rename = "_sProfileUrl", default)]
    profile_url: String,
    #[serde(rename = "_tsDateAdded", default)]
    date_added: i64,
    #[serde(rename = "_tsDateModified", default)]
    date_modified: i64,
    #[serde(rename = "_bHasContentRatings", default)]
    has_content_ratings: bool,
    #[serde(rename = "_aSubmitter")]
    submitter: Option<GbSubmitterDto>,
    #[serde(rename = "_aCategory")]
    category: Option<GbProfileCategoryDto>,
    #[serde(rename = "_aSuperCategory")]
    super_category: Option<GbProfileCategoryDto>,
    #[serde(rename = "_aPreviewMedia")]
    preview_media: Option<GbPreviewMediaDto>,
    #[serde(rename = "_aFiles", default)]
    files: Vec<GbFileDto>,
}

pub fn build_client(proxy_url: &str) -> AppResult<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .user_agent("FastMOD/0.2 (Windows; Tauri)")
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600));

    let trimmed = proxy_url.trim();
    if !trimmed.is_empty() {
        let proxy = reqwest::Proxy::all(trimmed)
            .map_err(|e| AppError::InvalidConfig(format!("代理地址格式无效: {e}")))?;
        builder = builder.proxy(proxy);
    }

    Ok(builder.build()?)
}

fn join_img_url(base: &str, file: &str) -> Option<String> {
    let b = base.trim().trim_end_matches('/');
    let f = file.trim().trim_start_matches('/');
    if b.is_empty() || f.is_empty() {
        None
    } else {
        Some(format!("{b}/{f}"))
    }
}

pub fn strip_html_to_text(html: &str) -> String {
    let with_breaks = html
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("</p>", "\n")
        .replace("</li>", "\n")
        .replace("</div>", "\n")
        .replace("</h1>", "\n")
        .replace("</h2>", "\n")
        .replace("</h3>", "\n");

    let mut out = String::with_capacity(with_breaks.len());
    let mut in_tag = false;
    for ch in with_breaks.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }

    let decoded = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'");

    decoded
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

pub async fn resolve_game_id_by_name(client: &reqwest::Client, game_name: &str) -> AppResult<Option<i64>> {
    let url = format!("{GB_API_BASE}/Util/Game/NameMatch");
    let resp = client
        .get(url)
        .query(&[("_sName", game_name)])
        .send()
        .await?
        .error_for_status()?;
    let parsed: GbGameMatchResponse = resp.json().await?;
    Ok(parsed.records.into_iter().next().map(|r| r.id_row))
}

pub async fn fetch_game_categories(
    client: &reqwest::Client,
    gb_game_id: i64,
) -> AppResult<Vec<SyncedGbCategory>> {
    let top_url = format!("{GB_API_BASE}/Mod/Categories");
    let top_cats: Vec<GbCategoryDto> = client
        .get(&top_url)
        .query(&[
            ("_idGameRow", gb_game_id.to_string()),
            ("_sSort", "a_to_z".to_string()),
            ("_bShowEmpty", "true".to_string()),
        ])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let mut result = Vec::new();

    for top in top_cats {
        let lower = top.name.to_ascii_lowercase();
        let is_bangboo = lower.contains("bangboo");
        if is_bangboo || lower.contains("skin") || lower.contains("character") {
            let sub_cats: Vec<GbCategoryDto> = client
                .get(&top_url)
                .query(&[
                    ("_idCategoryRow", top.id_row.to_string()),
                    ("_sSort", "a_to_z".to_string()),
                    ("_bShowEmpty", "true".to_string()),
                ])
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;

            let group_name = if is_bangboo { "邦布" } else { "角色" };
            if !sub_cats.is_empty() {
                for sub in sub_cats {
                    result.push(SyncedGbCategory {
                        gb_category_id: sub.id_row,
                        name: sub.name,
                        exclusive: true,
                        icon_url: sub.icon_url.filter(|s| !s.trim().is_empty()),
                        group_name: group_name.to_string(),
                    });
                }
                continue;
            }
        }

        result.push(SyncedGbCategory {
            gb_category_id: top.id_row,
            name: top.name,
            exclusive: false,
            icon_url: top.icon_url.filter(|s| !s.trim().is_empty()),
            group_name: if is_bangboo {
                "邦布".to_string()
            } else {
                "功能与界面".to_string()
            },
        });
    }

    Ok(result)
}

fn normalize_section(section: &str) -> &'static str {
    match section.trim() {
        "Tool" => "Tool",
        "Sound" => "Sound",
        _ => "Mod",
    }
}

pub async fn browse_mods(
    client: &reqwest::Client,
    gb_game_id: i64,
    section: &str,
    gb_category_id: Option<i64>,
    search: Option<&str>,
    sort: &str,
    page: u32,
) -> AppResult<GbModListResponse> {
    let clean_search = search.map(str::trim).filter(|s| !s.is_empty());
    let page = page.max(1);
    let model = normalize_section(section);

    let dto: GbModListDto = if let Some(query) = clean_search {
        let url = format!("{GB_API_BASE}/Util/Search/Results");
        client
            .get(url)
            .query(&[
                ("_sModelName", model.to_string()),
                ("_sOrder", "best_match".to_string()),
                ("_idGameRow", gb_game_id.to_string()),
                ("_sSearchString", query.to_string()),
                ("_nPage", page.to_string()),
                ("_nPerpage", "20".to_string()),
            ])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?
    } else {
        let url = format!("{GB_API_BASE}/{model}/Index");
        let valid_sort = match sort {
            "Generic_MostLiked"
            | "Generic_MostDownloaded"
            | "Generic_MostViewed"
            | "Generic_LatestUpdated" => sort,
            _ => "Generic_Newest",
        };
        let mut params = vec![
            ("_nPerpage", "20".to_string()),
            ("_nPage", page.to_string()),
            ("_aFilters[Generic_Game]", gb_game_id.to_string()),
            ("_sSort", valid_sort.to_string()),
        ];
        if model == "Mod" {
            if let Some(cat_id) = gb_category_id {
                params.push(("_aFilters[Generic_Category]", cat_id.to_string()));
            }
        }
        client
            .get(url)
            .query(&params)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?
    };

    let records = dto
        .records
        .into_iter()
        .map(|r| {
            let first_img = r
                .preview_media
                .as_ref()
                .and_then(|pm| pm.images.first());
            let thumb = first_img.and_then(|img| {
                let f = img
                    .file_530
                    .as_deref()
                    .or(img.file_220.as_deref())
                    .unwrap_or(&img.file);
                join_img_url(&img.base_url, f)
            });
            let cover = first_img.and_then(|img| join_img_url(&img.base_url, &img.file));
            GbModSummary {
                id: r.id_row,
                name: r.name,
                author: r.submitter.map(|s| s.name).unwrap_or_default(),
                likes: r.like_count,
                views: r.view_count,
                date_added: r.date_added,
                date_modified: r.date_modified,
                profile_url: r.profile_url,
                thumbnail_url: thumb,
                cover_url: cover,
                category_name: r
                    .root_category
                    .map(|c| c.name)
                    .filter(|n| !n.trim().is_empty()),
                has_nsfw: r.has_content_ratings,
            }
        })
        .collect();

    const PER_PAGE: u32 = 20;
    let total_pages = if dto.metadata.record_count > 0 {
        ((dto.metadata.record_count as u64 + PER_PAGE as u64 - 1) / PER_PAGE as u64).max(1) as u32
    } else if dto.metadata.is_complete {
        page.max(1)
    } else {
        page + 1
    };

    Ok(GbModListResponse {
        records,
        total_count: dto.metadata.record_count,
        is_complete: dto.metadata.is_complete,
        page,
        per_page: PER_PAGE,
        total_pages,
    })
}

pub async fn fetch_mod_detail(
    client: &reqwest::Client,
    gb_mod_id: i64,
    section: &str,
) -> AppResult<GbModDetail> {
    let model = normalize_section(section);
    let url = format!("{GB_API_BASE}/{model}/{gb_mod_id}/ProfilePage");
    let dto: GbProfilePageDto = client
        .get(url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let images: Vec<String> = dto
        .preview_media
        .map(|pm| {
            pm.images
                .into_iter()
                .filter_map(|img| join_img_url(&img.base_url, &img.file))
                .collect()
        })
        .unwrap_or_default();

    let files: Vec<GbFileOption> = dto
        .files
        .into_iter()
        .filter(|f| !f.is_archived && !f.download_url.trim().is_empty())
        .map(|f| GbFileOption {
            id: f.id_row,
            filename: f.file,
            filesize: f.filesize,
            download_url: f.download_url,
            version: f.version.unwrap_or_default(),
            description: f.description.unwrap_or_default(),
            download_count: f.download_count,
            date_added: f.date_added,
        })
        .collect();

    let super_name = dto
        .super_category
        .as_ref()
        .map(|s| s.name.to_ascii_lowercase())
        .unwrap_or_default();
    let cat_is_char = super_name.contains("skin") || super_name.contains("character");

    let (category_id, category_name, category_icon_url) = match dto.category {
        Some(c) => (
            c.id_row,
            Some(c.name).filter(|s| !s.trim().is_empty()),
            c.icon_url.filter(|s| !s.trim().is_empty()),
        ),
        None => (None, None, None),
    };

    Ok(GbModDetail {
        id: dto.id_row,
        name: dto.name,
        author: dto.submitter.map(|s| s.name).unwrap_or_default(),
        version: dto.version.unwrap_or_default(),
        description_text: dto
            .text
            .as_deref()
            .map(strip_html_to_text)
            .unwrap_or_default(),
        profile_url: dto.profile_url,
        date_added: dto.date_added,
        date_modified: dto.date_modified,
        has_nsfw: dto.has_content_ratings,
        category_id,
        category_name,
        category_icon_url,
        category_is_character: cat_is_char,
        images,
        files,
    })
}

pub async fn download_file_streaming<F>(
    client: &reqwest::Client,
    url: &str,
    dest_path: &Path,
    control: &DownloadControl,
    mut on_progress: F,
) -> AppResult<DownloadOutcome>
where
    F: FnMut(u64, u64, u64, bool),
{
    if let Some(parent) = dest_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let mut known_total: u64 = 0;

    'outer: loop {
        if control.is_cancelled() {
            let _ = tokio::fs::remove_file(dest_path).await;
            return Ok(DownloadOutcome::Cancelled);
        }

        if control.is_paused() {
            let existing_len = tokio::fs::metadata(dest_path)
                .await
                .map(|m| m.len())
                .unwrap_or(0);
            on_progress(existing_len, known_total, 0, true);
            while control.is_paused() {
                if control.is_cancelled() {
                    let _ = tokio::fs::remove_file(dest_path).await;
                    return Ok(DownloadOutcome::Cancelled);
                }
                tokio::time::sleep(Duration::from_millis(120)).await;
            }
        }

        let resume_from = tokio::fs::metadata(dest_path)
            .await
            .map(|m| m.len())
            .unwrap_or(0);

        let mut req = client.get(url);
        if resume_from > 0 {
            req = req.header(reqwest::header::RANGE, format!("bytes={resume_from}-"));
        }

        let send_fut = req.send();
        tokio::pin!(send_fut);
        let resp = loop {
            if control.is_cancelled() {
                let _ = tokio::fs::remove_file(dest_path).await;
                return Ok(DownloadOutcome::Cancelled);
            }
            if control.is_paused() {
                on_progress(resume_from, known_total, 0, true);
                continue 'outer;
            }
            tokio::select! {
                res = &mut send_fut => break res?,
                _ = tokio::time::sleep(Duration::from_millis(100)) => {}
            }
        };

        let status = resp.status();
        if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE && resume_from > 0 {
            on_progress(resume_from, known_total.max(resume_from), 0, false);
            return Ok(DownloadOutcome::Completed);
        }
        let mut resp = resp.error_for_status()?;

        let (mut file, mut downloaded) =
            if status == reqwest::StatusCode::PARTIAL_CONTENT && resume_from > 0 {
                if let Some(rem) = resp.content_length() {
                    known_total = known_total.max(resume_from + rem);
                }
                let f = tokio::fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(dest_path)
                    .await?;
                (f, resume_from)
            } else {
                if let Some(len) = resp.content_length() {
                    known_total = len;
                }
                let f = tokio::fs::File::create(dest_path).await?;
                (f, 0u64)
            };

        let mut last_emit = Instant::now();
        let mut win_start = Instant::now();
        let mut win_bytes: u64 = 0;
        let mut current_speed: u64 = 0;

        on_progress(downloaded, known_total, 0, false);

        loop {
            let chunk_fut = resp.chunk();
            tokio::pin!(chunk_fut);
            let maybe_chunk = loop {
                if control.is_cancelled() {
                    drop(file);
                    let _ = tokio::fs::remove_file(dest_path).await;
                    return Ok(DownloadOutcome::Cancelled);
                }
                if control.is_paused() {
                    file.flush().await?;
                    on_progress(downloaded, known_total, 0, true);
                    continue 'outer;
                }
                tokio::select! {
                    res = &mut chunk_fut => break res?,
                    _ = tokio::time::sleep(Duration::from_millis(100)) => {}
                }
            };

            match maybe_chunk {
                Some(chunk) => {
                    if control.is_cancelled() {
                        drop(file);
                        let _ = tokio::fs::remove_file(dest_path).await;
                        return Ok(DownloadOutcome::Cancelled);
                    }
                    file.write_all(&chunk).await?;
                    let len = chunk.len() as u64;
                    downloaded += len;
                    win_bytes += len;

                    let elapsed = win_start.elapsed();
                    if last_emit.elapsed() >= Duration::from_millis(200) {
                        let secs = elapsed.as_secs_f64();
                        if secs > 0.01 {
                            current_speed = (win_bytes as f64 / secs) as u64;
                        }
                        on_progress(downloaded, known_total, current_speed, false);
                        last_emit = Instant::now();
                        if elapsed >= Duration::from_secs(1) {
                            win_start = Instant::now();
                            win_bytes = 0;
                        }
                    }

                    if control.is_paused() {
                        file.flush().await?;
                        on_progress(downloaded, known_total, 0, true);
                        continue 'outer;
                    }
                }
                None => {
                    file.flush().await?;
                    on_progress(downloaded, known_total.max(downloaded), 0, false);
                    return Ok(DownloadOutcome::Completed);
                }
            }
        }
    }
}

pub async fn download_preview_images(
    client: &reqwest::Client,
    urls: &[String],
    media_dir: &Path,
) -> AppResult<Vec<String>> {
    tokio::fs::create_dir_all(media_dir).await?;
    let mut saved = Vec::new();
    let stamp = chrono::Utc::now().timestamp_millis();

    for (idx, url) in urls.iter().take(8).enumerate() {
        let ext = url
            .split('?')
            .next()
            .and_then(|u| u.rsplit('.').next())
            .map(|e| e.to_ascii_lowercase())
            .filter(|e| matches!(e.as_str(), "jpg" | "jpeg" | "png" | "webp" | "gif"))
            .unwrap_or_else(|| "jpg".to_string());

        let dest = media_dir.join(format!("gb_{stamp}_{idx}.{ext}"));
        if let Ok(resp) = client.get(url).send().await {
            if resp.status().is_success() {
                if let Ok(bytes) = resp.bytes().await {
                    if !bytes.is_empty() && tokio::fs::write(&dest, &bytes).await.is_ok() {
                        saved.push(dest.to_string_lossy().to_string());
                    }
                }
            }
        }
    }

    Ok(saved)
}

pub fn build_translate_client(proxy_url: &str) -> AppResult<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(12));

    let trimmed = proxy_url.trim();
    if !trimmed.is_empty() {
        let proxy = reqwest::Proxy::all(trimmed)
            .map_err(|e| AppError::InvalidConfig(format!("代理地址格式无效: {e}")))?;
        builder = builder.proxy(proxy);
    }

    Ok(builder.build()?)
}

pub fn is_mostly_chinese(text: &str) -> bool {
    let mut cjk = 0usize;
    let mut non_ws = 0usize;
    for ch in text.chars() {
        if ch.is_whitespace() {
            continue;
        }
        non_ws += 1;
        if ('\u{4E00}'..='\u{9FFF}').contains(&ch) {
            cjk += 1;
        }
    }
    cjk >= 2 && non_ws > 0 && (cjk * 100 / non_ws) >= 30
}

pub fn split_text_chunks(text: &str, max_chars: usize) -> Vec<String> {
    let limit = max_chars.max(1);
    let mut chunks = Vec::new();
    let mut current = String::new();
    let mut current_chars = 0usize;

    for line in text.trim().lines() {
        let line_chars = line.chars().count();
        if line_chars > limit {
            if !current.is_empty() {
                chunks.push(std::mem::take(&mut current));
                current_chars = 0;
            }
            let mut piece = String::new();
            let mut piece_chars = 0usize;
            for ch in line.chars() {
                if piece_chars >= limit {
                    chunks.push(std::mem::take(&mut piece));
                    piece_chars = 0;
                }
                piece.push(ch);
                piece_chars += 1;
            }
            if !piece.is_empty() {
                chunks.push(piece);
            }
            continue;
        }

        let needed = if current.is_empty() {
            line_chars
        } else {
            line_chars + 1
        };
        if !current.is_empty() && current_chars + needed > limit {
            chunks.push(std::mem::take(&mut current));
            current_chars = 0;
        }
        if !current.is_empty() {
            current.push('\n');
            current_chars += 1;
        }
        current.push_str(line);
        current_chars += line_chars;
    }

    if !current.is_empty() {
        chunks.push(current);
    }
    chunks
}

pub fn parse_google_translate_json(val: &serde_json::Value) -> String {
    val.as_array()
        .and_then(|arr| arr.first())
        .and_then(|segs| segs.as_array())
        .map(|segs| {
            segs.iter()
                .filter_map(|seg| seg.as_array().and_then(|s| s.first()).and_then(|v| v.as_str()))
                .collect::<String>()
        })
        .unwrap_or_default()
}

pub fn parse_mymemory_json(val: &serde_json::Value) -> AppResult<String> {
    if let Some(status) = val.get("responseStatus").and_then(|v| v.as_i64()) {
        if status != 200 {
            let details = val
                .get("responseDetails")
                .and_then(|v| v.as_str())
                .unwrap_or("MyMemory error");
            return Err(AppError::Operation(details.to_string()));
        }
    }
    let translated = val
        .get("responseData")
        .and_then(|rd| rd.get("translatedText"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    let upper = translated.to_ascii_uppercase();
    if translated.is_empty()
        || upper.contains("MYMEMORY WARNING")
        || upper.contains("QUERY LENGTH LIMIT")
    {
        return Err(AppError::Operation("MyMemory 配额受限或返回空结果".into()));
    }
    Ok(translated.to_string())
}

async fn translate_via_edge(client: &reqwest::Client, text: &str) -> AppResult<String> {
    let tok_resp = client
        .get("https://edge.microsoft.com/translate/auth")
        .send()
        .await?
        .error_for_status()?;
    let token = tok_resp.text().await?;
    let token = token.trim();
    if token.is_empty() {
        return Err(AppError::Operation("Edge Auth 返回空令牌".into()));
    }

    let chunks = split_text_chunks(text, 2000);
    let mut out = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        let body = serde_json::json!([{ "Text": chunk }]);
        let resp = client
            .post("https://api-edge.cognitive.microsofttranslator.com/translate")
            .query(&[("from", ""), ("to", "zh-Hans"), ("api-version", "3.0")])
            .bearer_auth(token)
            .json(&body)
            .send()
            .await?
            .error_for_status()?;
        let val: serde_json::Value = resp.json().await?;
        let translated = val
            .as_array()
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("translations"))
            .and_then(|t| t.as_array())
            .and_then(|arr| arr.first())
            .and_then(|tr| tr.get("text"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if translated.trim().is_empty() {
            return Err(AppError::Operation("Edge 翻译返回空结果".into()));
        }
        out.push(translated.to_string());
    }
    Ok(out.join("\n"))
}

async fn translate_via_mymemory(client: &reqwest::Client, text: &str) -> AppResult<String> {
    let chunks = split_text_chunks(text, 420);
    let mut out = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        let resp = client
            .get("https://api.mymemory.translated.net/get")
            .query(&[("q", chunk.as_str()), ("langpair", "en|zh-CN")])
            .send()
            .await?
            .error_for_status()?;
        let val: serde_json::Value = resp.json().await?;
        out.push(parse_mymemory_json(&val)?);
    }
    Ok(out.join("\n"))
}

async fn translate_via_google(client: &reqwest::Client, text: &str) -> AppResult<String> {
    let chunks = split_text_chunks(text, 1200);
    let mut out = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        let resp = client
            .get("https://translate.googleapis.com/translate_a/single")
            .query(&[
                ("client", "gtx"),
                ("sl", "auto"),
                ("tl", "zh-CN"),
                ("dt", "t"),
                ("q", chunk.as_str()),
            ])
            .send()
            .await?
            .error_for_status()?;
        let val: serde_json::Value = resp.json().await?;
        let translated = parse_google_translate_json(&val);
        if translated.trim().is_empty() {
            return Err(AppError::Operation("Google 翻译返回空结果".into()));
        }
        out.push(translated);
    }
    Ok(out.join("\n"))
}

pub async fn translate_via_openai_compat(
    client: &reqwest::Client,
    api_base: &str,
    api_key: &str,
    model: &str,
    text: &str,
) -> AppResult<String> {
    let base = api_base.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err(AppError::InvalidConfig("自定义 AI 翻译 API 地址不能为空".into()));
    }
    let model_name = if model.trim().is_empty() {
        "qwen2.5:1.5b"
    } else {
        model.trim()
    };

    let url = format!("{base}/chat/completions");
    let body = serde_json::json!({
        "model": model_name,
        "temperature": 0.2,
        "messages": [
            {
                "role": "system",
                "content": "你是游戏 Mod 社区专业翻译。将用户输入翻译为自然流畅的简体中文，保留快捷键（如 Alt、Ctrl、F10）、角色名、版本号与原有换行，只输出译文不要解释。"
            },
            {
                "role": "user",
                "content": text
            }
        ]
    });

    let mut req = client.post(url).json(&body);
    let key = api_key.trim();
    if !key.is_empty() {
        req = req.bearer_auth(key);
    }

    let resp = req.send().await?.error_for_status()?;
    let val: serde_json::Value = resp.json().await?;
    let content = val
        .get("choices")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.first())
        .and_then(|first| first.get("message"))
        .and_then(|msg| msg.get("content"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .unwrap_or("");
    if content.is_empty() {
        return Err(AppError::Operation("OpenAI 兼容接口返回空译文".into()));
    }
    Ok(content.to_string())
}

pub async fn translate_to_zh_multi(
    client: &reqwest::Client,
    text: &str,
) -> AppResult<(String, &'static str)> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Ok((String::new(), "original"));
    }
    if is_mostly_chinese(trimmed) {
        return Ok((text.to_string(), "original"));
    }

    let mut errs = Vec::new();
    match translate_via_edge(client, trimmed).await {
        Ok(res) => return Ok((res, "Edge 翻译")),
        Err(e) => errs.push(format!("Edge: {e}")),
    }
    match translate_via_mymemory(client, trimmed).await {
        Ok(res) => return Ok((res, "MyMemory")),
        Err(e) => errs.push(format!("MyMemory: {e}")),
    }
    match translate_via_google(client, trimmed).await {
        Ok(res) => return Ok((res, "Google 翻译")),
        Err(e) => errs.push(format!("Google: {e}")),
    }

    Err(AppError::Operation(format!(
        "在线翻译源均不可用 ({})",
        errs.join(" | ")
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_strip_html_to_text() {
        let html = "<h3>Install</h3><p>Put into <b>Mods</b> &amp; press F10<br>Enjoy!</p>";
        let text = strip_html_to_text(html);
        assert_eq!(text, "Install\nPut into Mods & press F10\nEnjoy!");
    }

    #[test]
    fn test_parse_google_translate_response() {
        let sample = serde_json::json!([
            [
                ["按住 Alt 打开菜单\n", "Hold Alt to open menu\n"],
                ["享受模组", "Enjoy the mod"]
            ],
            null,
            "en"
        ]);
        assert_eq!(
            parse_google_translate_json(&sample),
            "按住 Alt 打开菜单\n享受模组"
        );
    }

    #[test]
    fn test_is_mostly_chinese() {
        assert!(!is_mostly_chinese("Hide UID\nA simple mod"));
        assert!(is_mostly_chinese("隐藏右下角 UID 模组"));
        assert!(!is_mostly_chinese("UID 1.0"));
    }

    #[test]
    fn test_split_text_chunks_unicode_safe() {
        let long = "绝区零测试".repeat(5); // 25 chars
        let chunks = split_text_chunks(&long, 7);
        assert_eq!(chunks.concat(), long);
        assert!(chunks.iter().all(|c| c.chars().count() <= 7));
    }

    #[test]
    fn test_parse_mymemory_json() {
        let ok = serde_json::json!({
            "responseStatus": 200,
            "responseData": { "translatedText": "一个简单的隐藏 UID 模组" }
        });
        assert_eq!(parse_mymemory_json(&ok).unwrap(), "一个简单的隐藏 UID 模组");

        let warn = serde_json::json!({
            "responseStatus": 200,
            "responseData": { "translatedText": "MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS" }
        });
        assert!(parse_mymemory_json(&warn).is_err());
    }

    #[test]
    fn test_download_control_atomic_flags() {
        let ctrl = DownloadControl::new();
        assert!(!ctrl.is_paused());
        assert!(!ctrl.is_cancelled());

        ctrl.paused.store(true, Ordering::Relaxed);
        assert!(ctrl.is_paused());

        ctrl.paused.store(false, Ordering::Relaxed);
        assert!(!ctrl.is_paused());

        ctrl.cancelled.store(true, Ordering::Relaxed);
        assert!(ctrl.is_cancelled());
    }
}
