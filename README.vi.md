# FrameBlendingForDiscord — v0.1.0

**Plugin Vencord dành riêng cho Vesktop trên Windows. Không hỗ trợ Discord Desktop chính thức hoặc Discord trên trình duyệt.**

[Bản tiếng Anh](README.md) · [Ghi chú phát hành](RELEASE_NOTES.md)

Bản nền tảng đầu tiên của plugin standalone, chốt từ prototype v0.9.5d. Tạo motion blur bằng cách tổng hợp nhiều frame capture thật qua GPU, giữ audio track gốc và stream trực tiếp qua Go Live.

## Cài đặt

1. Tải ZIP v0.1.0 từ [Releases](https://github.com/Ichizero2310/FrameBlending/releases) nếu đã phát hành, hoặc artifact `FrameBlending-v0.1.0-Vencord` tại [GitHub Actions](https://github.com/Ichizero2310/FrameBlending/actions/workflows/standalone.yml) khi build thành công (cần quyền truy cập GitHub).
2. Giải nén vào thư mục cố định. Dùng Vesktop nguyên bản, không dùng bridge cũ.
3. Vào Vesktop Settings → Open Developer Settings → Vencord Location → Change, chọn thư mục `dist` vừa giải nén. Khởi động lại Vesktop.
4. Bật FrameBlendingVesktop trong Vencord Plugins.
5. Chọn màn hình, chỉnh FrameBlending ngay dưới Stream Settings và nhấn Go Live. Chuột phải vào stream của mình → FrameBlending Control Center để xem biểu đồ và sao chép diagnostics.

Không cần Node.js, Git, pnpm, v0.8, Vesktop Bridge, OBS hay camera ảo trên máy người dùng. Không hỗ trợ Discord Desktop chính thức. Để gỡ, tắt plugin, khôi phục Vencord Location mặc định và khởi động lại.

## Cấu hình khởi đầu

720p60, Prefer Smoothness, Balanced (240 FPS mục tiêu, buffer 8, Even, Strength 100%, WebGL2, texture reuse bật, Adaptive 30 tắt). Cấu hình lưu ngay và áp dụng cho lần chia sẻ tiếp theo. Overlay và hộp thoại có thể hiện trên stream toàn màn hình.

## Tính năng và giới hạn

- Capture trực tiếp từ track đã được cấp phép, dự phòng bằng clone; giữ stream thường nếu FPS không đủ.
- Capture target 120–480 FPS; Even/Soft; Strength 0–100%; buffer 4/8/16.
- Preset, Screen Share Picker, Control Center, biểu đồ 60 giây, giao diện theo theme Discord và báo cáo cục bộ.
- Prototype v0.9.5 từng đo được 179,2 input FPS, 59 render FPS, 3,04 frame/blend, 2,5% drop và 3 skipped buckets. CI v0.9.5d thành công, UI được người dùng đánh giá tạm ổn. Đây không phải cam kết hiệu năng trên mọi máy.
- Mục tiêu 240 FPS không phải FPS đo được. Capture cửa sổ riêng ở FPS cao chưa được đảm bảo. Render FPS không phải FPS người xem thực nhận. Chưa có Shutter Angle hay chỉnh Strength trực tiếp trong lúc stream.

Nếu panel không xuất hiện sau khi Vesktop đổi giao diện, dùng Plugin Settings hoặc Control Center. Nếu capture bị giới hạn, gửi Copy diagnostics. Mã nguồn tại `standalone/`, source Vencord tương ứng đi kèm artifact. Giữ nguyên giấy phép GPL-3.0-or-later. Nguồn cảm hứng: [HasteClip Frame Blending for OBS](https://hasteclip.com/obs). Dự án không chính thức.
