import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

/** Ô nhập mật khẩu có nút ẩn/hiện */
export const PasswordInput: React.FC<PasswordInputProps> = ({ className = "", style, ...rest }) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className="admin-password-wrap">
      <input
        {...rest}
        type={visible ? "text" : "password"}
        className={`form-input ${className}`.trim()}
        style={style}
      />
      <button
        type="button"
        className="admin-password-toggle"
        onClick={() => setVisible((prev) => !prev)}
        tabIndex={-1}
        aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        title={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
};
