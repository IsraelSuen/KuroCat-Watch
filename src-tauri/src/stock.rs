// Limit the webview to quotes, charts and stock-name search. No caller-supplied URLs,
// filesystem paths, HTTP headers, account data or executable script responses.
fn market_url(codes: &[String], daily: bool, minute: bool) -> Result<String, String> {
    if codes.is_empty()
        || codes.len() > 60
        || ((daily || minute) && codes.len() != 1)
        || (daily && minute)
    {
        return Err("请求的证券数量无效".into());
    }
    for code in codes {
        let bytes = code.as_bytes();
        if bytes.len() != 8 || !matches!(&bytes[..2], b"sh" | b"sz" | b"bj")
            || !bytes[2..].iter().all(u8::is_ascii_digit) {
            return Err("证券代码错误".into());
        }
    }
    Ok(if minute {
        format!("https://web.ifzq.gtimg.cn/appstock/app/minute/query?code={}", codes[0])
    } else if daily {
        format!("https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={},day,,,160,qfq", codes[0])
    } else {
        format!("https://qt.gtimg.cn/q={}", codes.join(","))
    })
}

#[tauri::command]
pub async fn market_data(
    codes: Vec<String>,
    daily: bool,
    minute: bool,
) -> Result<tauri::ipc::Response, String> {
    let url = market_url(&codes, daily, minute)?;
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let mut bytes = Vec::with_capacity(16384);
            crate::updater::winhttp_client::get_stream(
                &url, concat!("KuroCatWatch/", env!("CARGO_PKG_VERSION")), Some("Cache-Control: no-cache\r\n"), 8_000, |chunk| {
                    if bytes.len() + chunk.len() > 768 * 1024 {
                        return Err("行情响应过大".into());
                    }
                    bytes.extend_from_slice(chunk);
                    Ok(())
                }
            )?;
            if bytes.is_empty() { return Err("行情源未返回数据".to_string()); }
            Ok(tauri::ipc::Response::new(bytes))
        }).await.map_err(|_| "行情任务中断".to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = url;
        Err("此版本的行情服务支持 Windows".into())
    }
}


// Only the fixed anonymous Tencent suggestion endpoint is reachable, not arbitrary URLs.
fn market_search_url(raw: &str) -> Result<String, String> {
    use std::fmt::Write;
    let key = raw.trim();
    if key.is_empty()
        || key.chars().count() > 40
        || !key.chars().any(char::is_alphanumeric)
        || key.chars().any(char::is_control)
    {
        return Err("请输入 1–40 个字符的证券名称或代码".into());
    }
    let mut url = String::from("https://smartbox.gtimg.cn/s3/?v=2&t=all&c=1&q=");
    for byte in key.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            url.push(char::from(byte));
        } else {
            let _ = write!(url, "%{byte:02X}");
        }
    }
    Ok(url)
}

#[tauri::command]
pub async fn market_search(keyword: String) -> Result<tauri::ipc::Response, String> {
    let url = market_search_url(&keyword)?;
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let mut bytes = Vec::with_capacity(2048);
            crate::updater::winhttp_client::get_stream(
                &url,
                concat!("KuroCatWatch/", env!("CARGO_PKG_VERSION")),
                None,
                6_000,
                |chunk| {
                    if bytes.len() + chunk.len() > 64 * 1024 {
                        return Err("搜索响应过大".into());
                    }
                    bytes.extend_from_slice(chunk);
                    Ok(())
                },
            )?;
            if bytes.is_empty() {
                return Err("搜索服务未返回数据".into());
            }
            Ok(tauri::ipc::Response::new(bytes))
        })
        .await
        .map_err(|_| "搜索请求中断".to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = url;
        Err("证券名称搜索需要 Windows 版".into())
    }
}
