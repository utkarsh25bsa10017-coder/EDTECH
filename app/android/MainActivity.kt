package `in`.prashnottar.app

import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/** Fills the strips behind the status bar (top colour) and the navigation bar (bottom colour). */
private class Bars(var top: Int, var bottom: Int) : Drawable() {
  var split = 0
  private val paint = Paint()
  override fun draw(canvas: Canvas) {
    val b = bounds
    paint.color = top
    canvas.drawRect(0f, 0f, b.width().toFloat(), split.toFloat(), paint)
    paint.color = bottom
    canvas.drawRect(0f, split.toFloat(), b.width().toFloat(), b.height().toFloat(), paint)
  }
  override fun setAlpha(alpha: Int) {}
  override fun setColorFilter(colorFilter: ColorFilter?) {}
  @Deprecated("Deprecated in Java")
  override fun getOpacity(): Int = PixelFormat.OPAQUE
}

class MainActivity : TauriActivity() {
  private lateinit var bars: Bars

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Android 15 draws apps under the status and navigation bars. Keep the page inside them
    // and above the keyboard, and colour the strips like the screen: the header's colour at
    // the top, the page's at the bottom. The page sends the exact colours once it has loaded
    // and whenever the theme changes (web/src/scripts/prefs.ts, syncBars).
    val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    val content = findViewById<View>(android.R.id.content)
    bars = Bars(Color.parseColor(if (night) "#1b2029" else "#ffffff"), Color.parseColor(if (night) "#0e1118" else "#e9eef7"))
    content.background = bars
    WindowCompat.setDecorFitsSystemWindows(window, false)
    @Suppress("DEPRECATION")
    run {
      window.statusBarColor = Color.TRANSPARENT
      window.navigationBarColor = Color.TRANSPARENT
    }
    icons(night)
    ViewCompat.setOnApplyWindowInsetsListener(content) { v, insets ->
      val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      v.setPadding(i.left, i.top, i.right, i.bottom)
      bars.split = i.top
      bars.invalidateSelf()
      WindowInsetsCompat.CONSUMED
    }
  }

  private fun icons(dark: Boolean) {
    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = !dark
      isAppearanceLightNavigationBars = !dark
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(object {
      @JavascriptInterface
      fun setBars(top: String, bottom: String, dark: Boolean) {
        runOnUiThread {
          try {
            bars.top = Color.parseColor(top)
            bars.bottom = Color.parseColor(bottom)
            bars.invalidateSelf()
            icons(dark)
          } catch (e: IllegalArgumentException) {
            // Not a colour: keep the bars as they are.
          }
        }
      }
    }, "PqShell")
  }
}
