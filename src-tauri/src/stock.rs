// Limit the webview to the two market-data operations. No caller-supplied URLs,
// filesystem paths, HTTP headers, account data or executable script responses.
fn market_url(codes: &[String], daily: bool) -> Result<String, String> {
    if codes.is_empty() || codes.len() > 60 || (daily && codes.len() != 1) {
        return Err("请求的证券数量无效".into());
    }
    for code in codes {
        let bytes = code.as_bytes();
        if bytes.len() != 8 || !matches!(&bytes[..2], b"sh" | b"sz" | b"bj")
            || !bytes[2..].iter().all(u8::is_ascii_digit) {
            return Err("证券代码错误".into());
        }
    }
    Ok(if daily {
        format!("https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={},day,,,160,qfq", codes[0])
    } else {
        format!("https://qt.gtimg.cn/q={}", codes.join(","))
    })
}

#[tauri::command]
pub async fn market_data(codes: Vec<String>, daily: bool) -> Result<tauri::ipc::Response, String> {
    let url = market_url(&codes, daily)?;
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let mut bytes = Vec::with_capacity(16384);
            crate::updater::winhttp_client::get_stream(
                &url, "KuroCatWatch/1.0", Some("Cache-Control: no-cache\r\n"), 8_000, |chunk| {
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
