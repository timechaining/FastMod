use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("数据库错误: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("IO 错误: {0}")]
    Io(#[from] std::io::Error),

    #[error("JSON 解析错误: {0}")]
    Json(#[from] serde_json::Error),

    #[error("压缩包错误: {0}")]
    Zip(#[from] zip::result::ZipError),

    #[error("7z 解压错误: {0}")]
    SevenZ(String),

    #[error("未找到资源: {0}")]
    NotFound(String),

    #[error("配置无效: {0}")]
    InvalidConfig(String),

    #[error("操作失败: {0}")]
    Operation(String),

    #[error("网络请求错误: {0}")]
    Http(#[from] reqwest::Error),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
