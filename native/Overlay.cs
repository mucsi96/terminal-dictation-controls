using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace TerminalDictationOverlay
{
    public static class OverlayApplication
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr context);

        [STAThread]
        public static void Run()
        {
            // Per-monitor coordinates, including monitors with different scaling.
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (OverlayWindow window = new OverlayWindow())
            using (ApplicationContext context = new ApplicationContext())
            {
                IntPtr handle = window.Handle; // Create without showing/activating.
                window.FormClosed += delegate { context.ExitThread(); };
                Thread reader = new Thread(delegate()
                {
                    try
                    {
                        string line;
                        while ((line = Console.ReadLine()) != null)
                        {
                            string command = line;
                            window.BeginInvoke((Action)delegate { window.Command(command); });
                            if (command == "CLOSE") return;
                        }
                        window.BeginInvoke((Action)delegate { window.Close(); });
                    }
                    catch (InvalidOperationException) { }
                });
                reader.IsBackground = true;
                reader.Start();
                Console.WriteLine("READY");
                Console.Out.Flush();
                Application.Run(context);
            }
        }
    }

    internal sealed class OverlayWindow : Form
    {
        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr window);
        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y,
            int width, int height, uint flags);
        [DllImport("user32.dll")]
        private static extern bool SystemParametersInfo(uint action, uint parameter, out int value, uint flags);

        private static bool AnimationEnabled
        {
            get
            {
                int enabled;
                return !SystemParametersInfo(0x1042, 0, out enabled, 0) || enabled != 0;
            }
        }

        private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        private readonly Stopwatch clock = Stopwatch.StartNew();
        private float scale = 1;
        private double animationStart;
        private double? sessionStart;
        private double visibility;
        private double fromVisibility;
        private double targetVisibility;
        private bool preparing = true;
        private int anchorX;
        private int anchorY;
        private string lastTime = "00:00";
        private readonly Color accent = Color.FromArgb(228, 232, 236);

        internal OverlayWindow()
        {
            Text = "Terminal Dictation";
            AccessibleName = "Terminal dictation status";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(12, 14, 17);
            DoubleBuffered = true;
            SetStyle(ControlStyles.ResizeRedraw, true);
            timer.Interval = 16;
            timer.Tick += delegate { TickAnimation(); };
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams value = base.CreateParams;
                value.ExStyle |= 0x08000000 | 0x00000080; // NOACTIVATE | TOOLWINDOW
                return value;
            }
        }

        protected override void WndProc(ref Message message)
        {
            if (message.Msg == 0x0021) // WM_MOUSEACTIVATE
            {
                message.Result = new IntPtr(3); // MA_NOACTIVATE, deliver the click.
                return;
            }
            base.WndProc(ref message);
        }

        private static void Emit(string message)
        {
            Console.WriteLine(message);
            Console.Out.Flush();
        }

        internal void Command(string command)
        {
            switch (command)
            {
                case "START":
                    preparing = true;
                    sessionStart = null;
                    lastTime = "00:00";
                    PlaceOnForegroundMonitor();
                    Animate(true);
                    Emit("STATE START");
                    break;
                case "ACTIVE":
                    if (!sessionStart.HasValue)
                        sessionStart = clock.Elapsed.TotalSeconds;
                    preparing = false;
                    // ACTIVE can be the first message after helper compilation.
                    if (!Visible && targetVisibility == 0)
                    {
                        PlaceOnForegroundMonitor();
                        Animate(true);
                    }
                    Invalidate();
                    Emit("STATE ACTIVE");
                    break;
                case "HIDE": Animate(false); break;
                case "CLOSE": Close(); break;
            }
        }

        private int Px(float value) { return (int)Math.Round(value * scale); }

        private void PlaceOnForegroundMonitor()
        {
            IntPtr foreground = GetForegroundWindow();
            uint dpi = GetDpiForWindow(foreground);
            scale = (dpi == 0 ? 96 : dpi) / 96f;
            Rectangle area = Screen.FromHandle(foreground).WorkingArea;
            Size = new Size(Px(280), Px(64));
            anchorX = area.Left + (area.Width - Width) / 2;
            anchorY = area.Bottom - Height - Px(24);
            using (GraphicsPath outline = Rounded(new RectangleF(0, 0, Width, Height), Px(10)))
            {
                Region old = Region;
                Region = new Region(outline);
                if (old != null) old.Dispose();
            }
        }

        private void Animate(bool show)
        {
            if (!show && !Visible) return;
            fromVisibility = visibility;
            targetVisibility = show ? 1 : 0;
            animationStart = clock.Elapsed.TotalMilliseconds;
            if (show && !Visible)
            {
                Opacity = 0;
                Location = new Point(anchorX, anchorY + Px(28));
                Show();
            }
            timer.Start();
            TickAnimation();
        }

        private void TickAnimation()
        {
            timer.Interval = AnimationEnabled ? 16 : 1000;
            double progress = Math.Min(1, (clock.Elapsed.TotalMilliseconds - animationStart) / 220);
            if (!AnimationEnabled) progress = 1;
            double eased = 1 - Math.Pow(1 - progress, 3);
            visibility = fromVisibility + (targetVisibility - fromVisibility) * eased;
            Opacity = Math.Max(0, Math.Min(1, visibility));
            SetWindowPos(Handle, new IntPtr(-1), anchorX, anchorY + Px((float)(28 * (1 - visibility))),
                0, 0, 0x0001 | 0x0010); // NOSIZE | NOACTIVATE
            if (progress >= 1 && targetVisibility == 0)
            {
                Hide();
                timer.Stop();
                Emit("STATE HIDDEN");
            }
            string elapsed = sessionStart.HasValue
                ? TimeSpan.FromSeconds(clock.Elapsed.TotalSeconds - sessionStart.Value).ToString(@"mm\:ss")
                : "00:00";
            if (lastTime != elapsed) lastTime = elapsed;
            Invalidate();
        }

        private static GraphicsPath Rounded(RectangleF rect, float radius)
        {
            GraphicsPath path = new GraphicsPath();
            float diameter = radius * 2;
            path.AddArc(rect.Left, rect.Top, diameter, diameter, 180, 90);
            path.AddArc(rect.Right - diameter, rect.Top, diameter, diameter, 270, 90);
            path.AddArc(rect.Right - diameter, rect.Bottom - diameter, diameter, diameter, 0, 90);
            path.AddArc(rect.Left, rect.Bottom - diameter, diameter, diameter, 90, 90);
            path.CloseFigure();
            return path;
        }

        protected override void OnPaint(PaintEventArgs args)
        {
            base.OnPaint(args);
            Graphics graphics = args.Graphics;
            graphics.ScaleTransform(scale, scale);
            graphics.SmoothingMode = SmoothingMode.AntiAlias;
            graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            using (GraphicsPath outline = Rounded(new RectangleF(0.5f, 0.5f, 279, 63), 10))
            using (Pen border = new Pen(Color.FromArgb(55, 59, 65)))
                graphics.DrawPath(border, outline);

            double seconds = AnimationEnabled ? clock.Elapsed.TotalSeconds : 0;
            if (preparing)
            {
                using (Pen track = new Pen(Color.FromArgb(50, 54, 59), 1.5f))
                using (Pen spinner = new Pen(accent, 1.5f))
                {
                    spinner.StartCap = spinner.EndCap = LineCap.Round;
                    graphics.DrawEllipse(track, 20, 23, 18, 18);
                    graphics.DrawArc(spinner, 20, 23, 18, 18, (float)(seconds * 160 % 360), 100);
                }
            }
            else
            {
                // Decorative session animation, deliberately not an audio meter.
                using (Pen bar = new Pen(accent, 2))
                {
                    bar.StartCap = bar.EndCap = LineCap.Round;
                    for (int i = 0; i < 5; i++)
                    {
                        float height = 4 + (float)((Math.Sin(seconds * 2.4 + i * 0.9) + 1) * 6);
                        graphics.DrawLine(bar, 19 + i * 5, 32 - height / 2, 19 + i * 5, 32 + height / 2);
                    }
                }
            }
            DrawText(graphics, "DICTATION", 56, 9, 9, Color.FromArgb(139, 146, 155), FontStyle.Regular);
            DrawText(graphics, preparing ? "PREPARING" : "ACTIVE", 56, 22, 13, accent, FontStyle.Regular);
            DrawText(graphics, "SPEAK AFTER START TONE", 56, 43, 8, Color.FromArgb(139, 146, 155), FontStyle.Regular);
            if (!preparing)
                DrawText(graphics, lastTime, 220, 24, 13, accent, FontStyle.Regular, "Consolas");
        }

        private static void DrawText(Graphics graphics, string text, float x, float y, float size, Color color, FontStyle style, string family = "Segoe UI")
        {
            using (Font font = new Font(family, size, style, GraphicsUnit.Pixel))
            using (SolidBrush brush = new SolidBrush(color))
                graphics.DrawString(text, font, brush, x, y);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                timer.Dispose();
            }
            base.Dispose(disposing);
        }
    }

}
