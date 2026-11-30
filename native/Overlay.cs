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
        private readonly OverlayButton stop = new OverlayButton(true);
        private readonly OverlayButton dismiss = new OverlayButton(false);
        private readonly ToolTip tips = new ToolTip();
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
        private readonly Color accent = Color.FromArgb(83, 221, 188);

        internal OverlayWindow()
        {
            Text = "Terminal Dictation";
            AccessibleName = "Terminal dictation status";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(23, 27, 34);
            DoubleBuffered = true;
            SetStyle(ControlStyles.ResizeRedraw, true);
            MakeButton(stop, "Stop dictation and insert text (Enter)");
            MakeButton(dismiss, "Hide overlay; keep recording (Esc)");
            stop.Click += delegate { Emit("STOP"); Animate(false); };
            dismiss.Click += delegate { Emit("DISMISS"); Animate(false); };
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

        private void MakeButton(Button button, string name)
        {
            button.BackColor = BackColor;
            button.TabStop = false;
            button.Cursor = Cursors.Hand;
            button.AccessibleName = name;
            tips.SetToolTip(button, name);
            Controls.Add(button);
        }

        internal void Command(string command)
        {
            switch (command)
            {
                case "START":
                    preparing = true;
                    sessionStart = null;
                    lastTime = "00:00";
                    stop.Enabled = false; // Native session may not exist yet.
                    PlaceOnForegroundMonitor();
                    Animate(true);
                    Emit("STATE START");
                    break;
                case "ACTIVE":
                    if (!sessionStart.HasValue)
                        sessionStart = clock.Elapsed.TotalSeconds;
                    preparing = false;
                    stop.Enabled = true;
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
            Size = new Size(Px(400), Px(92));
            anchorX = area.Left + (area.Width - Width) / 2;
            anchorY = area.Bottom - Height - Px(24);
            stop.Bounds = new Rectangle(Px(292), Px(26), Px(40), Px(40));
            dismiss.Bounds = new Rectangle(Px(340), Px(26), Px(40), Px(40));
            using (GraphicsPath outline = Rounded(new RectangleF(0, 0, Width, Height), Px(22)))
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
            using (GraphicsPath outline = Rounded(new RectangleF(0.5f, 0.5f, 399, 91), 22))
            using (Pen border = new Pen(Color.FromArgb(58, 68, 82)))
                graphics.DrawPath(border, outline);
            using (SolidBrush halo = new SolidBrush(Color.FromArgb(29, 54, 53)))
                graphics.FillEllipse(halo, 18, 22, 48, 48);

            double seconds = AnimationEnabled ? clock.Elapsed.TotalSeconds : 0;
            if (preparing)
            {
                using (Pen track = new Pen(Color.FromArgb(55, 91, 85), 3))
                using (Pen spinner = new Pen(accent, 3))
                {
                    spinner.StartCap = spinner.EndCap = LineCap.Round;
                    graphics.DrawEllipse(track, 31, 35, 22, 22);
                    graphics.DrawArc(spinner, 31, 35, 22, 22, (float)(seconds * 220 % 360), 100);
                }
            }
            else
            {
                // Decorative session animation, deliberately not an audio meter.
                using (Pen bar = new Pen(accent, 3))
                {
                    bar.StartCap = bar.EndCap = LineCap.Round;
                    for (int i = 0; i < 5; i++)
                    {
                        float height = 5 + (float)((Math.Sin(seconds * 3.4 + i * 0.9) + 1) * 7);
                        graphics.DrawLine(bar, 30 + i * 6, 46 - height / 2, 30 + i * 6, 46 + height / 2);
                    }
                }
            }
            DrawText(graphics, "TERMINAL DICTATION", 80, 13, 10, Color.FromArgb(147, 161, 179), FontStyle.Bold);
            DrawText(graphics, preparing ? "Getting ready\u2026" : "Dictation active", 80, 31, 17, Color.FromArgb(238, 244, 249), FontStyle.Bold);
            DrawText(graphics, "Speak after the start tone", 80, 57, 11, Color.FromArgb(162, 175, 191), FontStyle.Regular);
            if (!preparing)
                DrawText(graphics, lastTime, 253, 15, 10, accent, FontStyle.Regular);
        }

        private static void DrawText(Graphics graphics, string text, float x, float y, float size, Color color, FontStyle style)
        {
            using (Font font = new Font("Segoe UI", size, style, GraphicsUnit.Pixel))
            using (SolidBrush brush = new SolidBrush(color))
                graphics.DrawString(text, font, brush, x, y);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                timer.Dispose();
                tips.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    // Owner-drawn controls avoid font-dependent glyph alignment and native
    // square button chrome. Keep Button's click and accessibility behavior.
    internal sealed class OverlayButton : Button
    {
        private readonly bool stopIcon;
        private bool hovered;
        private bool pressed;

        internal OverlayButton(bool stopIcon)
        {
            this.stopIcon = stopIcon;
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            hovered = true;
            Invalidate();
            base.OnMouseEnter(e);
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            hovered = false;
            Invalidate();
            base.OnMouseLeave(e);
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            pressed = e.Button == MouseButtons.Left;
            Invalidate();
            base.OnMouseDown(e);
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            pressed = false;
            Invalidate();
            base.OnMouseUp(e);
        }

        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            pressed = false;
            Invalidate();
            base.OnMouseCaptureChanged(e);
        }

        protected override void OnEnabledChanged(EventArgs e)
        {
            Invalidate();
            base.OnEnabledChanged(e);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.ScaleTransform(Width / 40f, Height / 40f);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            bool highlight = Enabled && hovered;
            Color fill = stopIcon && Enabled ? Color.FromArgb(49, 33, 41) : Color.FromArgb(31, 37, 46);
            if (highlight) fill = stopIcon ? Color.FromArgb(74, 42, 53) : Color.FromArgb(46, 55, 68);
            if (pressed && Enabled) fill = Color.FromArgb(57, 63, 76);
            using (GraphicsPath shape = new GraphicsPath())
            {
                shape.AddArc(0.5f, 0.5f, 20, 20, 180, 90);
                shape.AddArc(19.5f, 0.5f, 20, 20, 270, 90);
                shape.AddArc(19.5f, 19.5f, 20, 20, 0, 90);
                shape.AddArc(0.5f, 19.5f, 20, 20, 90, 90);
                shape.CloseFigure();
                using (SolidBrush background = new SolidBrush(fill))
                using (Pen border = new Pen(stopIcon && Enabled
                    ? Color.FromArgb(90, 49, 62) : Color.FromArgb(54, 63, 77)))
                {
                    g.FillPath(background, shape);
                    g.DrawPath(border, shape);
                }
            }
            Color foreground = !Enabled ? Color.FromArgb(91, 99, 112)
                : stopIcon ? Color.FromArgb(255, 112, 132) : Color.FromArgb(184, 196, 211);
            if (stopIcon)
            {
                using (SolidBrush icon = new SolidBrush(foreground))
                    g.FillRectangle(icon, 14, 14, 12, 12);
            }
            else
            {
                using (Pen icon = new Pen(foreground, 1.8f))
                {
                    icon.StartCap = icon.EndCap = LineCap.Round;
                    g.DrawLine(icon, 15, 15, 25, 25);
                    g.DrawLine(icon, 25, 15, 15, 25);
                }
            }
        }
    }
}
