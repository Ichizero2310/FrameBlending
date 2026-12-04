# FrameBlendingForDiscord

> **FrameBlendingForDiscord — plugin Vencord dành riêng cho Vesktop trên Windows.** Bản hiện tại [v0.1.0](https://github.com/Ichizero2310/FrameBlending/releases/tag/v0.1.0) không cần bridge. Xem [hướng dẫn cài đặt mới](https://github.com/Ichizero2310/FrameBlending/blob/feature/standalone-plugin/README.vi.md). Không hỗ trợ Discord Desktop chính thức hoặc trình duyệt. Tài liệu bên dưới chỉ dành cho bản prototype v0.9.0 cũ.

[Bản tiếng Anh](README.md) · [Ghi chú phát hành](RELEASE_NOTES.md)

Plugin Vencord thử nghiệm giúp tạo motion blur cho Discord Go Live bằng cách lấy nhiều khung hình đầu vào, tổng hợp bằng GPU WebGL2 rồi truyền video đã xử lý trực tiếp qua Vesktop. Giữ lại audio track của stream gốc; không cần projector, OBS hoặc camera ảo.

**Lưu ý quan trọng:** bản 0.9.0 chỉ blend toàn màn hình. Không phải plugin kéo thả cho Vencord nguyên bản, không hỗ trợ Discord Desktop native và chưa hỗ trợ blend cửa sổ riêng (v0.9.1 là bản thử nghiệm khác). Cần Vesktop Bridge tương thích. EXE phát hành là trình nâng cấp và build hai repo có sẵn, không phải bộ cài Vesktop độc lập.

## Yêu cầu

- Windows x64, GPU hỗ trợ WebGL2 được khuyến nghị.
- Hai repo `%USERPROFILE%\Vencord` và `%USERPROFILE%\Vesktop` có sẵn Node.js, pnpm và dependencies.
- Nếu dùng EXE: Vesktop đã chạy được bản v0.8 với mã nguồn đúng mẫu. Commit Vesktop dùng làm nền tảng có tiền tố `5a88ee7`; commit Vencord chính xác chưa được ghi lại.

## Cài đặt bản nâng cấp v0.8 → v0.9.0

1. Vào Releases của repo, tải `FrameBlending-Vesktop-v09-Setup.exe`. So sánh SHA-256 với `SHA256SUMS.txt` nếu có. EXE chưa ký số, không tắt tính năng bảo mật của Windows để chạy; có thể kiểm tra mã nguồn và tự build EXE.
2. Thoát hoàn toàn Discord và Vesktop. Mở EXE bằng quyền người dùng bình thường. Xem đường dẫn rồi nhập `y` để xác nhận.
3. Setup kiểm tra source v0.8, sao lưu, cài userplugin + bridge, sau đó tự build Vencord và Vesktop. Nếu source không khớp, setup dừng. Không tự cài Node.js hoặc pnpm.
4. Mở `%USERPROFILE%\Vesktop\Launch-FrameBlending-v09.cmd`. Trong Vesktop Settings → Open Developer Settings → Vencord Location → Change, chọn `%USERPROFILE%\Vencord\dist` rồi khởi động lại.
5. Vào Settings → Vencord → Plugins, bật `FrameBlendingVesktop`. Chọn toàn màn hình và stream 720p60.

Máy chưa có v0.8: xem [hướng dẫn cài từ mã nguồn](docs/manual-install.md). Chưa kiểm thử end-to-end trên Windows cho cách này. Không dùng EXE để ghi đè bản v0.9.1 hoặc bản source đã chỉnh sửa khác.

## Cấu hình khuyến nghị

| Tùy chọn | Giá trị |
| --- | --- |
| Capture FPS | 240 (mục tiêu, không phải tốc độ thực tế) |
| Stream | 720p60 |
| Mode | Even |
| Strength | 100% |
| Backend | WebGL2 |
| Overlay | Tắt mặc định; bật khi đo hiệu năng |

Plugin hỗ trợ mục tiêu 120/180/240/360/480 FPS, Even/Soft, Strength 0–100% theo bước 25%, Auto/WebGL2/Canvas2D. Dừng stream trước khi đổi cài đặt. Thay đổi có tác dụng từ lần share kế tiếp. Overlay có thể xuất hiện trên stream toàn màn hình.

## Kiểm tra hoạt động

Mở Console Vesktop, tìm log `[FrameBlending v0.9] Plugin ready`, `Legacy input`, `Preflight`, `Direct output`, `Live stats` và `stopped`. Nếu không có Direct output, kiểm tra bridge, bật plugin và chọn đúng toàn màn hình. Nhờ người xem xác nhận motion blur, hình ảnh và âm thanh; FPS engine không phải FPS thực tế người xem nhận được.

Bản v0.7c trước đây từng đạt khoảng 179 FPS capture, 59 FPS render, trung bình 3,04 frame/blend ở 720p60; người xem xác nhận có motion blur và audio. Đây không phải benchmark đã xác nhận cho v0.9.0, cũng không đảm bảo hiệu suất trên máy khác.

## Lỗi thường gặp / khôi phục

- `Unexpected source` hoặc `does not match working v0.8`: không bỏ qua kiểm tra; sử dụng source tương thích hoặc cài thủ công theo tài liệu.
- `Could not resolve ... Bridge`: thư mục bridge không phải plugin, không đặt trong Vencord `src/userplugins`.
- Không thấy plugin: kiểm tra bản build Vencord, Vencord Location và khởi động lại.
- Chỉ 30–60 FPS: kiểm tra toàn màn hình với nội dung chuyển động. v0.9.0 không blend cửa sổ riêng.
- Nếu lỗi build, xem `%USERPROFILE%\FrameBlending-v09-install.log`. Setup tự rollback source khi bắt được lỗi; output build có thể vẫn chưa đầy đủ.

Backup tại `%USERPROFILE%\FrameBlending-v08-backup-*`. Khôi phục hai file source từ backup, xóa riêng bridge/plugin/launcher do setup thêm và build lại hai repo. Xem [chi tiết rollback](docs/installer-original.md).

## Phát triển / giấy phép

Mã plugin nằm tại `payload/frameBlendingVesktop/`, bridge tại `payload/bridge/`, installer Go tại `main.go`. Cách build EXE từ Go 1.23+ nằm trong [README tiếng Anh](README.md#build-the-installer-from-source). GPL-3.0-or-later; giữ bản quyền upstream. Đây là dự án không chính thức, chưa được kiểm thử full build và runtime v0.9.0 trên Windows trong môi trường phát hành này.

### Nguồn cảm hứng và tham khảo

Dự án lấy cảm hứng từ [HasteClip Frame Blending for OBS](https://hasteclip.com/obs), đặc biệt là phương pháp tổng hợp nhiều khung hình tốc độ cao và hai chế độ Even/Soft. Xin cảm ơn các nhà phát triển và cộng tác viên HasteClip. Tham khảo thêm [mã nguồn HasteClip](https://github.com/HasteClip/hasteclip). FrameBlending cho Vesktop sử dụng cách triển khai riêng với Electron/Chromium và WebGL2 để tích hợp Discord Go Live; đây không phải bản port chính thức hay dự án liên kết với HasteClip.
